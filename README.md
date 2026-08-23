# 🔊 TTS Downloader

Web app tải file MP3 từ Google Translate Text-to-Speech, hỗ trợ tiếng Việt và tiếng Anh.

## Tính năng

- Chọn ngôn ngữ: Tiếng Việt hoặc English
- Nhập văn bản, nhấn Download → trình duyệt tải về file `.mp3`
- Tên file MP3 = nội dung văn bản đã nhập
- Không lưu file trên server (xử lý hoàn toàn trong bộ nhớ)

---

## Cách chạy

### Chạy trực tiếp (Python)

**Yêu cầu:** Python 3.9+

```bash
# 1. Cài dependencies
pip install -r requirements.txt

# 2. Khởi động server
python app.py
```

Truy cập: **http://localhost:5000**

---

### Chạy bằng Docker

**Yêu cầu:** Docker đã được cài đặt

```bash
# 1. Build image
docker build -t gtts-app .

# 2. Chạy container
docker run -p 5000:5000 gtts-app
```

Truy cập: **http://localhost:5000**

**Các lệnh Docker hữu ích:**

```bash
# Chạy nền (detached)
docker run -d -p 5000:5000 --name gtts gtts-app

# Dừng container
docker stop gtts

# Bật debug mode
docker run -p 5000:5000 -e FLASK_DEBUG=1 gtts-app
```

---

## Cấu trúc project

```
.
├── app.py                  # Flask backend
├── requirements.txt        # Dependencies
├── Dockerfile
├── templates/
│   └── index.html          # Giao diện người dùng
└── static/
    └── css/
        └── style.css
```

## Biến môi trường

| Biến          | Mặc định | Mô tả                     |
| ------------- | -------- | ------------------------- |
| `FLASK_DEBUG` | `0`      | Đặt `1` để bật debug mode |
