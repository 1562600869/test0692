import http.server
import json
import sqlite3
import urllib.parse
import os
import re
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "minsu.db")
STATIC_DIR = os.path.dirname(os.path.abspath(__file__))


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    conn = get_db()
    c = conn.cursor()
    c.execute("""
        CREATE TABLE IF NOT EXISTS rooms (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            room_number TEXT NOT NULL UNIQUE,
            room_type TEXT NOT NULL CHECK(room_type IN ('大床房', '双床房', '家庭套房')),
            base_price INTEGER NOT NULL CHECK(base_price > 0)
        )
    """)
    c.execute("""
        CREATE TABLE IF NOT EXISTS bookings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            guest_name TEXT NOT NULL,
            guest_phone TEXT NOT NULL,
            room_id INTEGER NOT NULL,
            check_in_date TEXT NOT NULL,
            check_out_date TEXT NOT NULL,
            actual_price INTEGER NOT NULL CHECK(actual_price >= 0),
            status TEXT NOT NULL DEFAULT '待入住' CHECK(status IN ('待入住', '已入住', '已离店', '已取消')),
            created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
            FOREIGN KEY (room_id) REFERENCES rooms(id),
            CHECK(check_in_date < check_out_date)
        )
    """)
    c.execute("CREATE INDEX IF NOT EXISTS idx_bookings_room ON bookings(room_id)")
    c.execute("CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status)")
    c.execute("CREATE INDEX IF NOT EXISTS idx_bookings_check_in ON bookings(check_in_date)")
    c.execute("CREATE INDEX IF NOT EXISTS idx_bookings_check_out ON bookings(check_out_date)")
    conn.commit()
    conn.close()


def format_price(fen):
    if fen is None:
        return "¥0"
    return f"¥{fen / 100:.2f}"


class MinsuHandler(http.server.BaseHTTPRequestHandler):

    def log_message(self, format, *args):
        pass

    def send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False, default=str).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", len(body))
        self.end_headers()
        self.wfile.write(body)

    def send_error_json(self, message, status=400):
        self.send_json({"error": message}, status)

    def read_body(self):
        length = int(self.headers.get("Content-Length", 0))
        if length == 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def get_room_status(self, room_id):
        conn = get_db()
        today = datetime.now().strftime("%Y-%m-%d")
        row = conn.execute(
            "SELECT status FROM bookings WHERE room_id=? AND status IN ('待入住','已入住') AND check_out_date > ? ORDER BY check_in_date LIMIT 1",
            (room_id, today),
        ).fetchone()
        conn.close()
        if row is None:
            return "空闲"
        if row["status"] == "已入住":
            return "已入住"
        return "已预订"

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"

        if path == "/":
            self.serve_file("index.html", "text/html; charset=utf-8")
        elif path == "/style.css":
            self.serve_file("style.css", "text/css; charset=utf-8")
        elif path == "/app.js":
            self.serve_file("app.js", "application/javascript; charset=utf-8")
        elif path == "/api/rooms":
            self.handle_get_rooms()
        elif path == "/api/bookings":
            self.handle_get_bookings()
        elif path == "/api/today":
            self.handle_get_today()
        elif path == "/api/stats/monthly":
            self.handle_get_monthly_stats()
        elif re.match(r"^/api/rooms/\d+$", path):
            room_id = int(path.split("/")[-1])
            self.handle_get_room(room_id)
        elif re.match(r"^/api/bookings/\d+$", path):
            booking_id = int(path.split("/")[-1])
            self.handle_get_booking(booking_id)
        else:
            self.send_error_json("Not Found", 404)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/")

        if path == "/api/rooms":
            self.handle_create_room()
        elif path == "/api/bookings":
            self.handle_create_booking()
        else:
            self.send_error_json("Not Found", 404)

    def do_PUT(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/")

        if re.match(r"^/api/rooms/\d+$", path):
            room_id = int(path.split("/")[-1])
            self.handle_update_room(room_id)
        elif re.match(r"^/api/bookings/\d+$", path):
            booking_id = int(path.split("/")[-1])
            self.handle_update_booking(booking_id)
        else:
            self.send_error_json("Not Found", 404)

    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/")

        if re.match(r"^/api/rooms/\d+$", path):
            room_id = int(path.split("/")[-1])
            self.handle_delete_room(room_id)
        elif re.match(r"^/api/bookings/\d+$", path):
            booking_id = int(path.split("/")[-1])
            self.handle_delete_booking(booking_id)
        else:
            self.send_error_json("Not Found", 404)

    def serve_file(self, filename, content_type):
        filepath = os.path.join(STATIC_DIR, filename)
        if not os.path.exists(filepath):
            self.send_error_json("File Not Found", 404)
            return
        with open(filepath, "rb") as f:
            body = f.read()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", len(body))
        self.end_headers()
        self.wfile.write(body)

    def handle_get_rooms(self):
        conn = get_db()
        rows = conn.execute("SELECT * FROM rooms ORDER BY room_number").fetchall()
        conn.close()
        rooms = []
        for r in rows:
            rooms.append({
                "id": r["id"],
                "room_number": r["room_number"],
                "room_type": r["room_type"],
                "base_price": r["base_price"],
                "base_price_display": format_price(r["base_price"]),
                "status": self.get_room_status(r["id"]),
            })
        self.send_json(rooms)

    def handle_get_room(self, room_id):
        conn = get_db()
        row = conn.execute("SELECT * FROM rooms WHERE id=?", (room_id,)).fetchone()
        conn.close()
        if row is None:
            self.send_error_json("房间不存在", 404)
            return
        self.send_json({
            "id": row["id"],
            "room_number": row["room_number"],
            "room_type": row["room_type"],
            "base_price": row["base_price"],
            "base_price_display": format_price(row["base_price"]),
            "status": self.get_room_status(row["id"]),
        })

    def handle_create_room(self):
        data = self.read_body()
        room_number = data.get("room_number", "").strip()
        room_type = data.get("room_type", "").strip()
        base_price = data.get("base_price")

        if not room_number:
            self.send_error_json("房间号不能为空")
            return
        if room_type not in ("大床房", "双床房", "家庭套房"):
            self.send_error_json("房型必须为大床房、双床房或家庭套房")
            return
        if base_price is None or int(base_price) <= 0:
            self.send_error_json("基础价格必须为正整数")
            return

        conn = get_db()
        try:
            cursor = conn.execute(
                "INSERT INTO rooms (room_number, room_type, base_price) VALUES (?, ?, ?)",
                (room_number, room_type, int(base_price)),
            )
            conn.commit()
            room_id = cursor.lastrowid
        except sqlite3.IntegrityError:
            conn.close()
            self.send_error_json("房间号已存在")
            return
        conn.close()
        self.send_json({"id": room_id, "message": "房间添加成功"}, 201)

    def handle_update_room(self, room_id):
        data = self.read_body()
        conn = get_db()
        row = conn.execute("SELECT * FROM rooms WHERE id=?", (room_id,)).fetchone()
        if row is None:
            conn.close()
            self.send_error_json("房间不存在", 404)
            return

        room_number = data.get("room_number", row["room_number"]).strip()
        room_type = data.get("room_type", row["room_type"]).strip()
        base_price = data.get("base_price", row["base_price"])

        if not room_number:
            conn.close()
            self.send_error_json("房间号不能为空")
            return
        if room_type not in ("大床房", "双床房", "家庭套房"):
            conn.close()
            self.send_error_json("房型必须为大床房、双床房或家庭套房")
            return
        if int(base_price) <= 0:
            conn.close()
            self.send_error_json("基础价格必须为正整数")
            return

        try:
            conn.execute(
                "UPDATE rooms SET room_number=?, room_type=?, base_price=? WHERE id=?",
                (room_number, room_type, int(base_price), room_id),
            )
            conn.commit()
        except sqlite3.IntegrityError:
            conn.close()
            self.send_error_json("房间号已存在")
            return
        conn.close()
        self.send_json({"message": "房间更新成功"})

    def handle_delete_room(self, room_id):
        conn = get_db()
        row = conn.execute("SELECT * FROM rooms WHERE id=?", (room_id,)).fetchone()
        if row is None:
            conn.close()
            self.send_error_json("房间不存在", 404)
            return
        active = conn.execute(
            "SELECT COUNT(*) as cnt FROM bookings WHERE room_id=? AND status IN ('待入住','已入住')",
            (room_id,),
        ).fetchone()
        if active["cnt"] > 0:
            conn.close()
            self.send_error_json("该房间有进行中的预订，无法删除")
            return
        conn.execute("DELETE FROM bookings WHERE room_id=?", (room_id,))
        conn.execute("DELETE FROM rooms WHERE id=?", (room_id,))
        conn.commit()
        conn.close()
        self.send_json({"message": "房间已删除"})

    def handle_get_bookings(self):
        conn = get_db()
        rows = conn.execute(
            """SELECT b.*, r.room_number, r.room_type, r.base_price
               FROM bookings b JOIN rooms r ON b.room_id = r.id
               ORDER BY b.created_at DESC"""
        ).fetchall()
        conn.close()
        bookings = []
        for r in rows:
            bookings.append({
                "id": r["id"],
                "guest_name": r["guest_name"],
                "guest_phone": r["guest_phone"],
                "room_id": r["room_id"],
                "room_number": r["room_number"],
                "room_type": r["room_type"],
                "check_in_date": r["check_in_date"],
                "check_out_date": r["check_out_date"],
                "actual_price": r["actual_price"],
                "actual_price_display": format_price(r["actual_price"]),
                "status": r["status"],
                "created_at": r["created_at"],
            })
        self.send_json(bookings)

    def handle_get_booking(self, booking_id):
        conn = get_db()
        row = conn.execute(
            """SELECT b.*, r.room_number, r.room_type
               FROM bookings b JOIN rooms r ON b.room_id = r.id
               WHERE b.id=?""",
            (booking_id,),
        ).fetchone()
        conn.close()
        if row is None:
            self.send_error_json("预订不存在", 404)
            return
        self.send_json({
            "id": row["id"],
            "guest_name": row["guest_name"],
            "guest_phone": row["guest_phone"],
            "room_id": row["room_id"],
            "room_number": row["room_number"],
            "room_type": row["room_type"],
            "check_in_date": row["check_in_date"],
            "check_out_date": row["check_out_date"],
            "actual_price": row["actual_price"],
            "actual_price_display": format_price(row["actual_price"]),
            "status": row["status"],
            "created_at": row["created_at"],
        })

    def check_booking_conflict_tx(self, conn, room_id, check_in, check_out, exclude_id=None):
        if exclude_id:
            row = conn.execute(
                """SELECT COUNT(*) as cnt FROM bookings
                   WHERE room_id=? AND status IN ('待入住','已入住')
                   AND id != ?
                   AND check_in_date < ? AND check_out_date > ?""",
                (room_id, exclude_id, check_out, check_in),
            ).fetchone()
        else:
            row = conn.execute(
                """SELECT COUNT(*) as cnt FROM bookings
                   WHERE room_id=? AND status IN ('待入住','已入住')
                   AND check_in_date < ? AND check_out_date > ?""",
                (room_id, check_out, check_in),
            ).fetchone()
        return row["cnt"] > 0

    def handle_create_booking(self):
        data = self.read_body()
        guest_name = data.get("guest_name", "").strip()
        guest_phone = data.get("guest_phone", "").strip()
        room_id = data.get("room_id")
        check_in_date = data.get("check_in_date", "").strip()
        check_out_date = data.get("check_out_date", "").strip()
        actual_price = data.get("actual_price")

        if not guest_name:
            self.send_error_json("客人姓名不能为空")
            return
        if not guest_phone:
            self.send_error_json("联系方式不能为空")
            return
        if not room_id:
            self.send_error_json("请选择房间")
            return
        if not check_in_date or not check_out_date:
            self.send_error_json("请填写入住和离店日期")
            return
        if check_in_date >= check_out_date:
            self.send_error_json("离店日期必须晚于入住日期")
            return
        if actual_price is None or int(actual_price) < 0:
            self.send_error_json("实际价格不能为负数")
            return

        conn = get_db()
        try:
            room = conn.execute("SELECT * FROM rooms WHERE id=?", (int(room_id),)).fetchone()
            if room is None:
                conn.close()
                self.send_error_json("房间不存在")
                return

            cursor = conn.execute(
                """INSERT INTO bookings (guest_name, guest_phone, room_id, check_in_date, check_out_date, actual_price)
                   SELECT ?, ?, ?, ?, ?, ?
                   WHERE NOT EXISTS (
                       SELECT 1 FROM bookings
                       WHERE room_id = ?
                         AND status IN ('待入住','已入住')
                         AND check_in_date < ?
                         AND check_out_date > ?
                   )""",
                (
                    guest_name, guest_phone, int(room_id), check_in_date, check_out_date, int(actual_price),
                    int(room_id), check_out_date, check_in_date
                ),
            )
            conn.commit()

            if cursor.rowcount == 0:
                conn.close()
                self.send_error_json("该房间在所选日期范围内已有预订，存在冲突")
                return

            booking_id = cursor.lastrowid
        except Exception as e:
            conn.rollback()
            self.send_error_json(f"创建预订失败: {str(e)}")
            return
        finally:
            conn.close()

        self.send_json({"id": booking_id, "message": "预订创建成功"}, 201)

    def handle_update_booking(self, booking_id):
        data = self.read_body()
        action = data.get("action", "")

        conn = get_db()
        row = conn.execute("SELECT * FROM bookings WHERE id=?", (booking_id,)).fetchone()
        if row is None:
            conn.close()
            self.send_error_json("预订不存在", 404)
            return

        if action == "checkin":
            if row["status"] != "待入住":
                conn.close()
                self.send_error_json("只有待入住的预订才能确认入住")
                return
            conn.execute("UPDATE bookings SET status='已入住' WHERE id=?", (booking_id,))
            conn.commit()
            conn.close()
            self.send_json({"message": "入住确认成功"})
        elif action == "checkout":
            if row["status"] != "已入住":
                conn.close()
                self.send_error_json("只有已入住的预订才能办理离店")
                return
            conn.execute("UPDATE bookings SET status='已离店' WHERE id=?", (booking_id,))
            conn.commit()
            conn.close()
            self.send_json({"message": "离店结账成功"})
        elif action == "cancel":
            if row["status"] not in ("待入住", "已入住"):
                conn.close()
                self.send_error_json("该预订状态无法取消")
                return
            conn.execute("UPDATE bookings SET status='已取消' WHERE id=?", (booking_id,))
            conn.commit()
            conn.close()
            self.send_json({"message": "预订已取消"})
        else:
            new_price = data.get("actual_price")
            new_check_in = data.get("check_in_date")
            new_check_out = data.get("check_out_date")
            new_room_id = data.get("room_id")

            updates = []
            params = []

            if new_check_in:
                updates.append("check_in_date=?")
                params.append(new_check_in)
            if new_check_out:
                updates.append("check_out_date=?")
                params.append(new_check_out)

            effective_check_in = new_check_in or row["check_in_date"]
            effective_check_out = new_check_out or row["check_out_date"]
            if effective_check_in >= effective_check_out:
                conn.close()
                self.send_error_json("离店日期必须晚于入住日期")
                return

            if new_room_id:
                room = conn.execute("SELECT * FROM rooms WHERE id=?", (int(new_room_id),)).fetchone()
                if room is None:
                    conn.close()
                    self.send_error_json("房间不存在")
                    return
                updates.append("room_id=?")
                params.append(int(new_room_id))

            if new_price is not None:
                if int(new_price) < 0:
                    conn.close()
                    self.send_error_json("实际价格不能为负数")
                    return
                updates.append("actual_price=?")
                params.append(int(new_price))

            if not updates:
                conn.close()
                self.send_error_json("没有需要更新的字段")
                return

            effective_room_id = int(new_room_id) if new_room_id else row["room_id"]

            try:
                full_params = params[:]
                full_params.append(booking_id)
                full_params.append(effective_room_id)
                full_params.append(booking_id)
                full_params.append(effective_check_out)
                full_params.append(effective_check_in)

                update_sql = f"""
                    UPDATE bookings SET {', '.join(updates)}
                    WHERE id = ?
                      AND NOT EXISTS (
                          SELECT 1 FROM bookings
                          WHERE room_id = ?
                            AND status IN ('待入住','已入住')
                            AND id != ?
                            AND check_in_date < ?
                            AND check_out_date > ?
                      )
                """
                cursor = conn.execute(update_sql, full_params)
                conn.commit()

                if cursor.rowcount == 0:
                    conn.close()
                    self.send_error_json("该房间在所选日期范围内已有预订，存在冲突")
                    return
            except Exception as e:
                conn.rollback()
                self.send_error_json(f"更新预订失败: {str(e)}")
                return
            finally:
                conn.close()

            self.send_json({"message": "预订更新成功"})

    def handle_delete_booking(self, booking_id):
        conn = get_db()
        row = conn.execute("SELECT * FROM bookings WHERE id=?", (booking_id,)).fetchone()
        if row is None:
            conn.close()
            self.send_error_json("预订不存在", 404)
            return
        conn.execute("DELETE FROM bookings WHERE id=?", (booking_id,))
        conn.commit()
        conn.close()
        self.send_json({"message": "预订已删除"})

    def handle_get_today(self):
        today = datetime.now().strftime("%Y-%m-%d")
        conn = get_db()
        arrivals = conn.execute(
            """SELECT b.*, r.room_number, r.room_type
               FROM bookings b JOIN rooms r ON b.room_id = r.id
               WHERE b.check_in_date=? AND b.status='待入住'
               ORDER BY r.room_number""",
            (today,),
        ).fetchall()
        departures = conn.execute(
            """SELECT b.*, r.room_number, r.room_type
               FROM bookings b JOIN rooms r ON b.room_id = r.id
               WHERE b.check_out_date=? AND b.status='已入住'
               ORDER BY r.room_number""",
            (today,),
        ).fetchall()
        conn.close()

        def fmt(r):
            return {
                "id": r["id"],
                "guest_name": r["guest_name"],
                "guest_phone": r["guest_phone"],
                "room_id": r["room_id"],
                "room_number": r["room_number"],
                "room_type": r["room_type"],
                "check_in_date": r["check_in_date"],
                "check_out_date": r["check_out_date"],
                "actual_price": r["actual_price"],
                "actual_price_display": format_price(r["actual_price"]),
                "status": r["status"],
            }

        self.send_json({
            "arrivals": [fmt(r) for r in arrivals],
            "departures": [fmt(r) for r in departures],
        })

    def handle_get_monthly_stats(self):
        now = datetime.now()
        year = now.year
        month = now.month
        month_start = f"{year}-{month:02d}-01"
        if month == 12:
            month_end = f"{year + 1}-01-01"
        else:
            month_end = f"{year}-{month + 1:02d}-01"

        conn = get_db()
        rows = conn.execute(
            """SELECT r.room_type, COUNT(*) as count, SUM(b.actual_price) as total_price
               FROM bookings b JOIN rooms r ON b.room_id = r.id
               WHERE b.status='已离店'
               AND b.check_out_date >= ? AND b.check_out_date < ?
               GROUP BY r.room_type
               ORDER BY r.room_type""",
            (month_start, month_end),
        ).fetchall()
        conn.close()

        by_type = []
        grand_total = 0
        for r in rows:
            total = r["total_price"] or 0
            grand_total += total
            by_type.append({
                "room_type": r["room_type"],
                "count": r["count"],
                "total_price": total,
                "total_price_display": format_price(total),
            })

        self.send_json({
            "year": year,
            "month": month,
            "by_type": by_type,
            "grand_total": grand_total,
            "grand_total_display": format_price(grand_total),
        })


def main():
    init_db()
    port = 8086
    server = http.server.HTTPServer(("0.0.0.0", port), MinsuHandler)
    print(f"民宿管理系统已启动: http://localhost:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n服务器已停止")
        server.server_close()


if __name__ == "__main__":
    main()
