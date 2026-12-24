"""前端静态服务器启动脚本：修正 Windows 注册表导致的 .js MIME 错误（ES Module 要求 text/javascript）。

用法：cd 项目根目录 && backend/.venv/Scripts/python.exe frontend/serve.py
浏览器访问 http://127.0.0.1:5500/
"""
import http.server
import mimetypes
import os
import functools

# Windows 注册表可能把 .js 映射为 text/plain，强制修正
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("application/json", ".json")

PORT = 5500
FRONTEND_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)))

os.chdir(FRONTEND_DIR)


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    """禁用缓存，避免浏览器缓存旧的错误 MIME 响应。"""

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        super().end_headers()


handler = functools.partial(NoCacheHandler)
print(f"前端静态服务器: http://127.0.0.1:{PORT}/  (目录: {FRONTEND_DIR})")
http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler).serve_forever()
