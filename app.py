import io
import os
import re
from flask import Flask, render_template, request, send_file, jsonify
from gtts import gTTS

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 32 * 1024  # 32 KB cap prevents oversized POST bodies

ALLOWED_LANGS = {"vi", "en"}
MAX_TEXT_LEN = 500


def sanitize_filename(text: str) -> str:
    """Return ASCII-safe filename stem from raw text (max 60 chars)."""
    safe = re.sub(r"[^\w\s-]", "", text)
    safe = re.sub(r"\s+", " ", safe).strip()
    return safe[:60] if safe else "audio"


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/download", methods=["POST"])
def download():
    text = request.form.get("text", "").strip()
    lang = request.form.get("lang", "vi")

    if not text:
        return jsonify({"error": "Text cannot be empty."}), 400
    if lang not in ALLOWED_LANGS:
        return jsonify({"error": "Invalid language selection."}), 400
    if len(text) > MAX_TEXT_LEN:
        return jsonify({"error": f"Text too long (max {MAX_TEXT_LEN} chars)."}), 400

    filename = sanitize_filename(text) + ".mp3"

    try:
        buf = io.BytesIO()
        tts = gTTS(text=text, lang=lang)
        tts.write_to_fp(buf)
        buf.seek(0)
    except Exception:
        return jsonify({"error": "Failed to generate audio. Please try again."}), 503

    return send_file(
        buf,
        mimetype="audio/mpeg",
        as_attachment=True,
        download_name=filename,
    )


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=os.getenv("FLASK_DEBUG") == "1")