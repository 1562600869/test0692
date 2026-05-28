## 1. 架构设计

```mermaid
flowchart TB
    subgraph "前端"
        A["HTML/CSS/JS 原生页面"]
    end
    subgraph "后端 Python标准库"
        B["http.server HTTP服务"]
        C["REST API 路由处理"]
    end
    subgraph "数据层"
        D["SQLite 数据库"]
    end
    A -->|"HTTP请求"| B
    B --> C
    C --> D
```

## 2. 技术说明

- **前端**：原生 HTML5 + CSS3 + JavaScript（ES6+），无框架依赖
- **后端**：Python 3 标准库（http.server, json, sqlite3, urllib），零外部包
- **数据库**：SQLite 3，文件存储 `minsu.db`
- **启动方式**：`python server.py` 启动于 8086 端口

## 3. 路由定义

| 路由 | 方法 | 用途 |
|------|------|------|
| `/` | GET | 主页面 index.html |
| `/api/rooms` | GET | 获取所有房间 |
| `/api/rooms` | POST | 新增房间 |
| `/api/rooms/{id}` | PUT | 修改房间 |
| `/api/rooms/{id}` | DELETE | 删除房间 |
| `/api/bookings` | GET | 获取所有预订 |
| `/api/bookings` | POST | 新增预订（含冲突检查） |
| `/api/bookings/{id}` | PUT | 修改预订（入住确认/离店结账等） |
| `/api/bookings/{id}` | DELETE | 取消预订 |
| `/api/today` | GET | 今日到店和离店客人 |
| `/api/stats/monthly` | GET | 本月收入统计（按房型分类） |

## 4. API 定义

### 4.1 房间相关

```typescript
interface Room {
  id: number
  room_number: string    // 房间号
  room_type: string      // 大床房/双床房/家庭套房
  base_price: number     // 基础价格（整数分）
  status: string         // 空闲/已入住/已预订（计算得出）
}
```

### 4.2 预订相关

```typescript
interface Booking {
  id: number
  guest_name: string     // 客人姓名
  guest_phone: string    // 联系方式
  room_id: number        // 关联房间ID
  room_number: string    // 房间号（查询时关联）
  room_type: string      // 房型（查询时关联）
  check_in_date: string  // 入住日期 YYYY-MM-DD
  check_out_date: string // 离店日期 YYYY-MM-DD
  actual_price: number   // 实际价格（整数分）
  status: string         // 待入住/已入住/已离店/已取消
  created_at: string     // 创建时间
}
```

### 4.3 今日提醒

```typescript
interface TodayReminder {
  arrivals: Booking[]    // 今日到店
  departures: Booking[] // 今日离店
}
```

### 4.4 月度统计

```typescript
interface MonthlyStats {
  year: number
  month: number
  by_type: {
    room_type: string
    count: number         // 订单数
    total_price: number   // 总收入（分）
  }[]
  grand_total: number     // 总收入（分）
}
```

## 5. 服务器架构

```mermaid
flowchart LR
    A["MyHandler(BaseHTTPRequestHandler)"] --> B["路由分发"]
    B --> C["房间API处理"]
    B --> D["预订API处理"]
    B --> E["统计API处理"]
    B --> F["静态文件服务"]
    C --> G["RoomService"]
    D --> H["BookingService"]
    E --> I["StatsService"]
    G --> J["SQLite"]
    H --> J
    I --> J
```

## 6. 数据模型

### 6.1 数据模型定义

```mermaid
erDiagram
    Room {
        int id PK
        string room_number
        string room_type
        int base_price
    }
    Booking {
        int id PK
        string guest_name
        string guest_phone
        int room_id FK
        string check_in_date
        string check_out_date
        int actual_price
        string status
        string created_at
    }
    Room ||--o{ Booking : "has"
```

### 6.2 数据定义语言

```sql
CREATE TABLE IF NOT EXISTS rooms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_number TEXT NOT NULL UNIQUE,
    room_type TEXT NOT NULL CHECK(room_type IN ('大床房', '双床房', '家庭套房')),
    base_price INTEGER NOT NULL CHECK(base_price > 0)
);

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
);

CREATE INDEX IF NOT EXISTS idx_bookings_room ON bookings(room_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
CREATE INDEX IF NOT EXISTS idx_bookings_check_in ON bookings(check_in_date);
CREATE INDEX IF NOT EXISTS idx_bookings_check_out ON bookings(check_out_date);
```
