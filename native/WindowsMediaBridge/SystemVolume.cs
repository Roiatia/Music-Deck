using System;
using System.Runtime.InteropServices;

/// Master volume of the default playback device, through Windows Core Audio.
sealed class SystemVolume
{
    readonly Action changed;
    readonly IMMDeviceEnumerator devices = (IMMDeviceEnumerator)new MMDeviceEnumerator();
    readonly object gate = new object();
    string deviceId;
    IAudioEndpointVolume endpoint;
    Callback callback; // kept in a field so it is not collected while Windows holds it

    public SystemVolume(Action changed) => this.changed = changed;

    /// null: the computer has no playback device.
    public object Read()
    {
        lock (gate)
        {
            if (!Open()) return null;
            Check(endpoint.GetMasterVolumeLevelScalar(out var level));
            Check(endpoint.GetMute(out var muted));
            return new { level = (int)Math.Round(level * 100), muted };
        }
    }

    public void Change(int percent)
    {
        lock (gate)
        {
            if (!Open()) return;
            Check(endpoint.GetMasterVolumeLevelScalar(out var level));
            Check(endpoint.SetMasterVolumeLevelScalar(Math.Min(1, Math.Max(0, level + percent / 100f)), IntPtr.Zero));
            if (percent > 0) Check(endpoint.SetMute(false, IntPtr.Zero)); // like the volume keys on a keyboard
        }
    }

    public void ToggleMute()
    {
        lock (gate)
        {
            if (!Open()) return;
            Check(endpoint.GetMute(out var muted));
            Check(endpoint.SetMute(!muted, IntPtr.Zero));
        }
    }

    // shortcut: a change of default device shows at the next media or volume event, register an
    // IMMNotificationClient if that turns out to be too late.
    bool Open()
    {
        if (devices.GetDefaultAudioEndpoint(0, 1, out var device) != 0) { deviceId = null; endpoint = null; return false; }
        Check(device.GetId(out var id));
        if (id == deviceId) return true;
        var iid = typeof(IAudioEndpointVolume).GUID;
        Check(device.Activate(ref iid, 23, IntPtr.Zero, out var activated));
        endpoint = (IAudioEndpointVolume)activated;
        callback = new Callback(changed);
        Check(endpoint.RegisterControlChangeNotify(callback));
        deviceId = id;
        return true;
    }

    static void Check(int result) => Marshal.ThrowExceptionForHR(result);

    sealed class Callback : IAudioEndpointVolumeCallback
    {
        readonly Action changed;
        public Callback(Action changed) => this.changed = changed;
        public int OnNotify(IntPtr data) { changed(); return 0; }
    }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class MMDeviceEnumerator { }

    // The methods must stay in this order: COM finds them by position.
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int flow, int states, out IntPtr collection);
        [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int context, IntPtr parameters, [MarshalAs(UnmanagedType.IUnknown)] out object result);
        [PreserveSig] int OpenPropertyStore(int access, out IntPtr store);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume
    {
        [PreserveSig] int RegisterControlChangeNotify(IAudioEndpointVolumeCallback callback);
        [PreserveSig] int UnregisterControlChangeNotify(IAudioEndpointVolumeCallback callback);
        [PreserveSig] int GetChannelCount(out uint count);
        [PreserveSig] int SetMasterVolumeLevel(float decibels, IntPtr eventContext);
        [PreserveSig] int SetMasterVolumeLevelScalar(float level, IntPtr eventContext);
        [PreserveSig] int GetMasterVolumeLevel(out float decibels);
        [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
        [PreserveSig] int SetChannelVolumeLevel(uint channel, float decibels, IntPtr eventContext);
        [PreserveSig] int SetChannelVolumeLevelScalar(uint channel, float level, IntPtr eventContext);
        [PreserveSig] int GetChannelVolumeLevel(uint channel, out float decibels);
        [PreserveSig] int GetChannelVolumeLevelScalar(uint channel, out float level);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool muted, IntPtr eventContext);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool muted);
    }

    [ComImport, Guid("657804FA-D6AD-4496-8A60-352752AF4F89"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolumeCallback
    {
        [PreserveSig] int OnNotify(IntPtr data);
    }
}
