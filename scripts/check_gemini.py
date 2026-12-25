#!/usr/bin/env python3
"""Check that GEMINI_API_KEY works and the configured models are available.

    cd backend && uv run python ../scripts/check_gemini.py

If the chat model is not available for your key, set GEMINI_MODEL in
backend/.env to one of the listed "flash" models (e.g. gemini-3.5-flash).
"""

from __future__ import annotations

from google import genai

from app.assistant.config import get_assistant_settings


def main() -> None:
    settings = get_assistant_settings()
    if not settings.llm_configured or settings.gemini_api_key is None:
        raise SystemExit("GEMINI_API_KEY is not set in backend/.env")
    client = genai.Client(api_key=settings.gemini_api_key.get_secret_value())

    names = sorted(
        m.name.removeprefix("models/") for m in client.models.list() if m.name
    )
    print("Models available to this key (flash / embedding):")
    for name in names:
        if "flash" in name or "embedding" in name:
            print(f"  {name}")

    for label, model in [
        ("chat", settings.gemini_model),
        ("embedding", settings.gemini_embedding_model),
    ]:
        try:
            if label == "chat":
                reply = client.models.generate_content(model=model, contents="Say OK")
                result = (reply.text or "").strip()[:40]
            else:
                emb = client.models.embed_content(model=model, contents="hello")
                result = (
                    f"{len(emb.embeddings[0].values or [])} dimensions"
                    if emb.embeddings
                    else "?"
                )
            print(f"[OK]   {label} model '{model}': {result}")
        except Exception as exc:  # noqa: BLE001 - report any provider error
            print(f"[FAIL] {label} model '{model}': {exc}")
            print("       -> pick a model from the list above, update backend/.env")


if __name__ == "__main__":
    main()
