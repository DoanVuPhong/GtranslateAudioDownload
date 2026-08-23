from gtts import gTTS

text = "Xin chào, bạn có khỏe không?"

tts = gTTS(
    text=text,
    lang="vi"
)

tts.save("audio.mp3")