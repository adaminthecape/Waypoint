# Speech models

The speech features (`ctrl+t` dictation and `ctrl+y` read aloud in the TUI) run fully locally with [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx). The model files are git-ignored, so download them once after cloning. The app loads them from this folder at runtime. Nothing is downloaded automatically.

## Expected layout

```
models/
├── whisper-tiny/            # speech-to-text (src/llm/speech/stt.ts)
│   ├── tiny-encoder.onnx
│   ├── tiny-decoder.onnx
│   └── tiny-tokens.txt
└── kokoro/                  # text-to-speech (src/llm/speech/tts.ts)
    ├── kokoro.onnx
    ├── voices.bin
    ├── tokens.txt
    └── espeak-ng-data/      # whole folder from the archive
```

The file names must match exactly, because they are hard-coded in `src/llm/speech/stt.ts` and `src/llm/speech/tts.ts`.

## Kokoro (text-to-speech)

Download the archive from the sherpa-onnx release page:

<https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2>

Extract it with `tar` (included in Windows 10 and later, and in macOS and Linux):

```powershell
curl.exe -L -o kokoro-multi-lang-v1_0.tar.bz2 https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2
tar -xjf kokoro-multi-lang-v1_0.tar.bz2
```

Then copy the files into `models/kokoro/`:

- `kokoro-multi-lang-v1_0/model.onnx` → `kokoro/kokoro.onnx` (rename)
- `kokoro-multi-lang-v1_0/voices.bin` → `kokoro/voices.bin`
- `kokoro-multi-lang-v1_0/tokens.txt` → `kokoro/tokens.txt`
- `kokoro-multi-lang-v1_0/espeak-ng-data/` → `kokoro/espeak-ng-data/`

Take `model.onnx`, `voices.bin`, and `tokens.txt` from the same archive. Mixing files from different releases causes load errors.

## Whisper tiny (speech-to-text)

Download the Whisper tiny ONNX bundle from the sherpa-onnx ASR models release:

<https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models>

Look for `sherpa-onnx-whisper-tiny` (not `.en`). Extract it, then copy the encoder, decoder, and tokens files into `models/whisper-tiny/` under the names shown above. Use the non-quantized `.onnx` files. The app uses them with `language: 'en'`.

## Verifying

Start the TUI and press `ctrl+y` on an agent reply, or `ctrl+t` to dictate. If a model is missing, the status line shows a load error that names the failing component.
