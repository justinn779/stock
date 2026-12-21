"""包在 stock-backend 的假來源外面，加上「很慢」和「完全不回應」，並記錄每個請求何時開始、何時結束。

原本的 timeout 模式 30 秒就會關閉連線，後端背景工作的期限是 90 秒，測不到真正沒有回應的情況。
POST /__control/slow 設定規則 [{"match": 正規表示式, "mode": "delay"|"drip"|"hang", "seconds": 秒數}]，對「路徑?參數」比對。
  delay：等這麼久才開始回應；drip：立刻開始，每秒送一點，這麼久才送完；hang：永遠不回應，直到對方放棄
GET /__control/slow 取得紀錄；end 是 sent（送完）、client_closed（對方先關閉連線）
"""
import json
import re
import select
import socket
import sys
import time

sys.path.insert(0, "/app")
import server  # noqa: E402

rules, log = [], []


class Slow(server.Handler):
    def handle_request(self, body):
        if self.path == "/__control/slow":
            if self.command == "POST":
                rules[:] = json.loads(body)
                log.clear()
            self.reply(log)
            return
        if self.path.startswith("/__control/"):
            super().handle_request(body)
            return
        self.rule = next((r for r in rules if re.search(r["match"], self.path)), None)
        entry = {"path": self.path, "mode": self.rule["mode"] if self.rule else "", "start": time.time(), "end": None, "seconds": None}
        log.append(entry)
        end = "sent"
        try:
            if self.rule and self.rule["mode"] in ("delay", "hang") and self.closed_within(self.rule.get("seconds")):
                end = "client_closed"
                self.close_connection = True
                return
            super().handle_request(body)
        except OSError:
            end = "client_closed"
            self.close_connection = True
        finally:
            entry.update(end=end, seconds=round(time.time() - entry["start"], 1))

    def closed_within(self, seconds):
        """等待，期間對方關閉連線就回傳 True。沒有秒數代表一直等。"""
        until = time.time() + (seconds or 3600)
        while time.time() < until:
            if select.select([self.connection], [], [], min(0.2, max(0, until - time.time())))[0]:
                try:
                    if not self.connection.recv(1, socket.MSG_PEEK):
                        return True
                except OSError:
                    return True
                time.sleep(0.2)
        return False

    def send(self, status, data, content_type):
        rule = getattr(self, "rule", None)
        if not rule or rule["mode"] != "drip":
            super().send(status, data, content_type)
            return
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        steps = int(rule["seconds"])
        size = len(data) // steps + 1
        for i in range(steps):
            time.sleep(1)
            self.wfile.write(data[i * size:(i + 1) * size])
            self.wfile.flush()


server.Handler = Slow
server.main()
