using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Windows.Media;
using Windows.Media.Control;
using Windows.Storage.Streams;
using Manager = Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager;
using Session = Windows.Media.Control.GlobalSystemMediaTransportControlsSession;

/// Writes one JSON line per change to stdout: {"current": id, "sessions": [...], "volume": {...}}.
/// Reads commands from stdin, one per line, and exits when stdin closes:
///   toggle|next|previous|stop|shuffle|repeat <session id>, seek:<ms> <session id>, volume:<+-percent>, mute,
///   image <path>, answered by {"image": path, "picture": {...} or null}
static class Program
{
    const int MaxArtwork = 512;
    const int PatienceMs = 2000;
    const int ArtworkPatienceMs = 1000; // less than PatienceMs, so the title still shows
    const int RetryMs = 5000;

    static readonly AutoResetEvent Wake = new AutoResetEvent(true);
    static volatile bool sessionsDirty = true;
    static volatile bool mediaDirty = true;
    static volatile Session[] sessions = new Session[0];
    static readonly SystemVolume Volume = new SystemVolume(() => Wake.Set());

    // shortcut: two sessions of one app (e.g. two browser windows) share an id and only the first is shown,
    // give sessions their own key when someone needs both.
    // Replaced, never cleared: a late answer then lands in the old one.
    static ConcurrentDictionary<string, Dictionary<string, object>> media = new ConcurrentDictionary<string, Dictionary<string, object>>();

    static async Task Main()
    {
        var manager = await Manager.RequestAsync();
        manager.SessionsChanged += (s, e) => { sessionsDirty = true; Wake.Set(); };
        manager.CurrentSessionChanged += (s, e) => Wake.Set();
        new Thread(ReadCommands) { IsBackground = true }.Start();

        string last = null;
        var silent = new HashSet<Session>(); // did not answer; left out until the next retry
        while (true)
        {
            Wake.WaitOne();
            Thread.Sleep(50); // one track change raises several events
            if (sessionsDirty) { sessionsDirty = false; Subscribe(manager); }
            if (mediaDirty) { mediaDirty = false; media = new ConcurrentDictionary<string, Dictionary<string, object>>(); silent.Clear(); }

            var list = new List<object>();
            foreach (var session in sessions)
            {
                if (silent.Contains(session)) continue;
                var known = media;
                try { list.Add(await Soon(() => Describe(session, known), PatienceMs)); }
                catch (TimeoutException) { silent.Add(session); Console.Error.WriteLine("session skipped: no answer"); }
                catch (Exception e) { Console.Error.WriteLine("session skipped: " + e.GetType().Name); } // the app may close at any moment
            }
            object volume = null;
            try { volume = Volume.Read(); }
            catch (Exception e) { Console.Error.WriteLine("volume skipped: " + e.GetType().Name); }
            var line = Json(new { current = manager.GetCurrentSession()?.SourceAppUserModelId, sessions = list, volume });
            if (line == last) continue;
            last = line;
            Write(line);
        }
    }

    static readonly StreamWriter Output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };

    static string Json(object value) => new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.Serialize(value);

    static void Write(string line)
    {
        lock (Output) Output.WriteLine(line); // state and image answers come from different threads
    }

    static void Subscribe(Manager manager)
    {
        foreach (var s in sessions)
        {
            s.MediaPropertiesChanged -= OnMedia;
            s.PlaybackInfoChanged -= OnPlayback;
            s.TimelinePropertiesChanged -= OnTimeline;
        }
        sessions = manager.GetSessions().GroupBy(s => s.SourceAppUserModelId).Select(g => g.First()).ToArray();
        foreach (var s in sessions)
        {
            s.MediaPropertiesChanged += OnMedia;
            s.PlaybackInfoChanged += OnPlayback;
            s.TimelinePropertiesChanged += OnTimeline;
        }
        mediaDirty = true;
    }

    static void OnMedia(Session s, MediaPropertiesChangedEventArgs e) { mediaDirty = true; Wake.Set(); }
    static void OnPlayback(Session s, PlaybackInfoChangedEventArgs e) => Wake.Set();
    static void OnTimeline(Session s, TimelinePropertiesChangedEventArgs e) => Wake.Set();

    /// A player that hangs never answers, and must not stop the others. Asks again later.
    static async Task<object> Soon(Func<Task<object>> ask, int patienceMs)
    {
        var answer = Task.Run(ask); // Windows can also block before it returns a task
        if (await Task.WhenAny(answer, Task.Delay(patienceMs)) == answer) return await answer;
        _ = Task.Delay(RetryMs).ContinueWith(_ => { mediaDirty = true; Wake.Set(); });
        throw new TimeoutException();
    }

    static async Task<object> Describe(Session session, ConcurrentDictionary<string, Dictionary<string, object>> known)
    {
        var id = session.SourceAppUserModelId;
        if (!known.TryGetValue(id, out var texts))
        {
            var p = await session.TryGetMediaPropertiesAsync();
            texts = new Dictionary<string, object>
            {
                ["title"] = p.Title ?? "",
                ["artist"] = p.Artist ?? "",
                ["album"] = p.AlbumTitle ?? "",
                ["artwork"] = await ReadArtwork(p.Thumbnail),
            };
            known[id] = texts;
        }
        var playback = session.GetPlaybackInfo();
        var time = session.GetTimelineProperties();
        var controls = playback.Controls;
        var length = (time.EndTime - time.StartTime).TotalMilliseconds;
        return new Dictionary<string, object>(texts)
        {
            ["id"] = id,
            ["status"] = playback.PlaybackStatus.ToString().ToLowerInvariant(),
            ["rate"] = playback.PlaybackRate ?? 1,
            ["positionMs"] = Math.Round((time.Position - time.StartTime).TotalMilliseconds),
            ["durationMs"] = length > 0 ? Math.Round(length) : (object)null, // live streams report no length
            ["updatedAt"] = time.LastUpdatedTime.ToUnixTimeMilliseconds(),
            ["canToggle"] = controls.IsPlayPauseToggleEnabled || controls.IsPlayEnabled || controls.IsPauseEnabled,
            ["canNext"] = controls.IsNextEnabled,
            ["canPrevious"] = controls.IsPreviousEnabled,
            ["canStop"] = controls.IsStopEnabled,
            ["canSeek"] = controls.IsPlaybackPositionEnabled,
            ["canShuffle"] = controls.IsShuffleEnabled,
            ["canRepeat"] = controls.IsRepeatEnabled,
            ["shuffle"] = playback.IsShuffleActive ?? false,
            ["repeat"] = (playback.AutoRepeatMode ?? MediaPlaybackAutoRepeatMode.None).ToString().ToLowerInvariant(),
        };
    }

    static async Task<object> ReadArtwork(IRandomAccessStreamReference thumbnail)
    {
        if (thumbnail == null) return null;
        try
        {
            return await Soon(async () =>
            {
                using (var source = await thumbnail.OpenReadAsync())
                using (var image = Image.FromStream(source.AsStreamForRead()))
                    return Describe(image);
            }, ArtworkPatienceMs);
        }
        catch (Exception e)
        {
            Console.Error.WriteLine("artwork skipped: " + e.GetType().Name);
            return null;
        }
    }

    static object ReadFile(string path)
    {
        try
        {
            using (var image = Image.FromFile(path)) return Describe(image);
        }
        catch (Exception e) // GDI+ reports a file that is no image as OutOfMemoryException
        {
            Console.Error.WriteLine("image skipped: " + e.GetType().Name);
            return null;
        }
    }

    static object Describe(Image image)
    {
        var scale = Math.Min(1.0, (double)MaxArtwork / Math.Max(image.Width, image.Height));
        int width = Math.Max(1, (int)(image.Width * scale)), height = Math.Max(1, (int)(image.Height * scale));
        using (var sharp = Resize(image, width, height))
        using (var tiny = Resize(image, 8, 8))
        using (var blurred = Resize(tiny, width, height)) // shrinking and enlarging is a cheap, strong blur
        using (var sample = Resize(image, 32, 32))
        {
            var (average, vivid) = Colors(sample);
            return new { uri = ToJpegUri(sharp), blurred = ToJpegUri(blurred), width, height, average, vivid };
        }
    }

    static Bitmap Resize(Image image, int width, int height)
    {
        var result = new Bitmap(width, height);
        using (var g = Graphics.FromImage(result))
        using (var edges = new ImageAttributes())
        {
            edges.SetWrapMode(WrapMode.TileFlipXY); // otherwise the border blends with black
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.DrawImage(image, new Rectangle(0, 0, width, height), 0, 0, image.Width, image.Height, GraphicsUnit.Pixel, edges);
        }
        return result;
    }

    /// The average color, and the color of the strongest hue. Without any strong hue both are the average.
    static (string average, string vivid) Colors(Bitmap image)
    {
        const int Hues = 18;
        var sums = new double[Hues + 1, 4]; // red, green, blue, weight; the last row holds all pixels
        for (int y = 0; y < image.Height; y++)
        for (int x = 0; x < image.Width; x++)
        {
            var c = image.GetPixel(x, y);
            double max = Math.Max(c.R, Math.Max(c.G, c.B)), min = Math.Min(c.R, Math.Min(c.G, c.B));
            var chroma = (max - min) / 255;
            Add(sums, Hues, c, 1);
            if (chroma > 0.15) Add(sums, (int)(c.GetHue() / 360 * Hues) % Hues, c, chroma * chroma);
        }
        var best = Enumerable.Range(0, Hues).OrderByDescending(h => sums[h, 3]).First();
        var average = Hex(sums, Hues);
        return (average, sums[best, 3] > 1 ? Hex(sums, best) : average);
    }

    static void Add(double[,] sums, int row, Color c, double weight)
    {
        sums[row, 0] += c.R * weight;
        sums[row, 1] += c.G * weight;
        sums[row, 2] += c.B * weight;
        sums[row, 3] += weight;
    }

    static string Hex(double[,] sums, int row) =>
        "#" + string.Concat(Enumerable.Range(0, 3).Select(i => ((int)Math.Round(sums[row, i] / sums[row, 3])).ToString("x2")));

    static string ToJpegUri(Bitmap image)
    {
        using (var jpeg = new MemoryStream())
        {
            image.Save(jpeg, ImageFormat.Jpeg);
            return "data:image/jpeg;base64," + Convert.ToBase64String(jpeg.ToArray());
        }
    }

    static void ReadCommands()
    {
        var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        string line;
        while ((line = input.ReadLine()) != null)
        {
            try { if (!Task.Run(() => Run(line)).Wait(PatienceMs)) Console.Error.WriteLine("command timed out"); }
            catch (Exception e) { Console.Error.WriteLine("command failed: " + e.GetBaseException().GetType().Name); }
        }
        Environment.Exit(0);
    }

    static async Task Run(string line)
    {
        var parts = line.Split(new[] { ' ' }, 2);
        var command = parts[0].Split(':');
        var value = parts[0] != "image" && command.Length == 2 ? long.Parse(command[1], CultureInfo.InvariantCulture) : 0;
        if (parts[0] == "image") { Write(Json(new { image = parts[1], picture = ReadFile(parts[1]) })); return; }
        if (command[0] == "volume") { Volume.Change((int)value); return; }
        if (command[0] == "mute") { Volume.ToggleMute(); return; }

        var session = parts.Length == 2 ? sessions.FirstOrDefault(s => s.SourceAppUserModelId == parts[1]) : null;
        if (session == null) return;
        var playback = session.GetPlaybackInfo();
        switch (command[0])
        {
            case "toggle": await session.TryTogglePlayPauseAsync(); break;
            case "next": await session.TrySkipNextAsync(); break;
            case "previous": await session.TrySkipPreviousAsync(); break;
            case "stop": await session.TryStopAsync(); break;
            case "shuffle": await session.TryChangeShuffleActiveAsync(!(playback.IsShuffleActive ?? false)); break;
            case "repeat":
                var mode = playback.AutoRepeatMode ?? MediaPlaybackAutoRepeatMode.None;
                await session.TryChangeAutoRepeatModeAsync(
                    mode == MediaPlaybackAutoRepeatMode.None ? MediaPlaybackAutoRepeatMode.List
                    : mode == MediaPlaybackAutoRepeatMode.List ? MediaPlaybackAutoRepeatMode.Track
                    : MediaPlaybackAutoRepeatMode.None);
                break;
            case "seek":
                var start = session.GetTimelineProperties().StartTime;
                await session.TryChangePlaybackPositionAsync((start + TimeSpan.FromMilliseconds(value)).Ticks);
                break;
        }
    }
}
