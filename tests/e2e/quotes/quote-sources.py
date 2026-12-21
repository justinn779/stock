"""包在 stock-backend 的假來源外面，加上四個報價來源。內容由測試用控制介面提供，這裡只負責路由、故障與紀錄。

GET  /__control/quotes  收到的報價請求 [{source, codes, at}]，at 是真實時間（秒）
POST /__control/quotes  {"bodies": {...}, "modes": {...}}，兩個都可以省略；"clearLog": true 清空紀錄
  bodies：FUGLE、YAHOO、ALPACA 是 {代號: 回應}；TWSE_MIS 是 {代號: {"ex": "tse"|"otc", ...欄位}}；US_DAILY 是 {代號: [[日期, 收盤], ...]}
  modes ：{來源: "ok"|"error"|"hang"|秒數}。hang 比後端的 8 秒逾時長；秒數是延遲這麼久才正常回應
"""
import json
import sys
import threading
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, unquote, urlsplit

sys.path.insert(0, "/app")
import server  # noqa: E402

NEW_YORK = timezone(timedelta(hours=-5))  # 測試日期都在冬令時間；映像檔沒有時區資料
bodies = {name: {} for name in ("FUGLE", "TWSE_MIS", "YAHOO", "ALPACA", "US_DAILY")}
modes, log, lock = {}, [], threading.Lock()


def daily_chart(rows):
    times = [int(datetime.fromisoformat(f"{day}T09:30").replace(tzinfo=NEW_YORK).timestamp()) for day, _ in rows]
    closes = [close for _, close in rows]
    quote = {k: closes for k in ("open", "high", "low", "close")} | {"volume": [1000000] * len(rows)}
    return {"chart": {"result": [{"meta": {"currency": "USD", "exchangeTimezoneName": "America/New_York"}, "timestamp": times,
                                  "indicators": {"quote": [quote], "adjclose": [{"adjclose": closes}]}}], "error": None}}


class Quotes(server.Handler):
    def handle_request(self, body):
        url = urlsplit(self.path)
        path, query = unquote(url.path), {k: v[0] for k, v in parse_qs(url.query).items()}
        if path == "/__control/quotes":
            self.control_quotes(body)
        elif path.startswith("/fugle/"):
            self.one("FUGLE", path.rsplit("/", 1)[1], {"statusCode": 404, "message": "Resource Not Found"})
        elif path == "/mis":
            self.mis(query.get("ex_ch", ""))
        elif path.startswith("/alpaca/"):
            codes = query.get("symbols", "").split(",")
            if self.ready("ALPACA", codes):
                self.reply({c: bodies["ALPACA"][c] for c in codes if c in bodies["ALPACA"]})
        elif path.startswith("/yahoo/v8/finance/chart/") and "period1" not in query:
            code = path.rsplit("/", 1)[1]
            missing = {"chart": {"result": None, "error": {"code": "Not Found", "description": "No data found"}}}
            if "range" in query:
                rows = bodies["US_DAILY"].get(code)
                self.reply(daily_chart(rows) if rows else missing, 200 if rows else 404)
            else:
                self.one("YAHOO", code, missing)
        else:
            super().handle_request(body)

    def control_quotes(self, body):
        with lock:
            if self.command == "POST":
                data = json.loads(body)
                for name, value in data.get("bodies", {}).items():
                    bodies[name] = value
                modes.update(data.get("modes", {}))
                if data.get("clearLog"):
                    log.clear()
            snapshot = list(log)
        self.reply(snapshot)

    def ready(self, source, codes):
        """記錄請求並處理故障。可以正常回應時回傳 True。"""
        with lock:
            log.append({"source": source, "codes": codes, "at": time.time()})
        mode = modes.get(source, "ok")
        if mode == "error":
            self.reply({"error": "simulated failure"}, 500)
            return False
        if mode == "hang":
            time.sleep(20)
            self.close_connection = True
            return False
        if mode != "ok":
            time.sleep(float(mode))
        return True

    def one(self, source, code, missing):
        if self.ready(source, [code]):
            found = bodies[source].get(code)
            self.reply(found or missing, 200 if found else 404)

    def mis(self, channels):
        """上市、上櫃都要用正確的前綴查；查不到的那一筆 c 是空字串，和真實回應相同。"""
        wanted = [c.removesuffix(".tw").split("_", 1) for c in channels.split("|") if "_" in c]
        if not self.ready("TWSE_MIS", sorted({code for _, code in wanted})):
            return
        rows = []
        for ex, code in wanted:
            row = bodies["TWSE_MIS"].get(code)
            rows.append(row if row and row["ex"] == ex else {"tv": "-", "s": "-", "c": "", "z": "-"})
        self.reply({"msgArray": rows, "referer": "", "userDelay": 5000, "rtcode": "0000", "rtmessage": "OK"})


server.Handler = Quotes
server.main()
