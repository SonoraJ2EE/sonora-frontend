# Sonora Frontend

Standalone Sonora frontend source, extracted from the `frontend-remake` branch.
Uses HTML/Thymeleaf templates, CSS, and native JavaScript modules.

## Preview

Requires Python 3. Run from the repository root:

```sh
python tools/preview.py --port 8766
```

Open http://127.0.0.1:8766. This preview uses demo data and does not run the
Spring backend or provide production authentication or payments.

## Validation

Requires Node.js 22 or later:

```sh
node tools/check.mjs
```

## Local API fixtures

For development and contract testing only:

```sh
python tools/api_fixture.py --port 8767
node tools/workflow_fixture.mjs --port 8771
```

The Python fixture also requires Node.js. Run each server in its own terminal.

## Structure

- `src/`: application layouts, feature templates, JavaScript, styles, and tests.
- `public/`: static images and assets.
- `tools/`: preview server, validation, and API fixtures.
- `docs/`: frontend architecture notes.

The backend is maintained separately in
[Sonora_backend](https://github.com/SonoraJ2EE/Sonora_backend).
