# Contributing

1. Install Node.js 24 or newer and the .NET SDK, then run `npm ci`.
2. Read [the architecture](docs/ARCHITECTURE.md). You do not need a device: the tests use a mock host and a mock music source.
3. Make one change per pull request. Add a test for new behavior.
4. Run `npm run typecheck` and `npm test`.
5. To test with the Node.js that ships with Control Deck:

   ```powershell
   $env:HOST_NODE = 'C:\Program Files (x86)\fifine Control Deck\node\node20.exe'; npm test
   ```

Say in the pull request what you tested on a real device and which one. Do not list a device as supported without that.

Contributions are published under the project's [MIT license](LICENSE).

Please do not add:

- code or images copied from other plugins, or from Control Deck
- passwords, tokens, logs or personal paths
- telemetry, paid services or AI services
- a dependency for something a few lines can do

For a bug, include the output of `scripts/collect-logs.ps1` after reading it yourself.
