let currentPage = 'dashboard';

const API = {
    rooms: '/api/rooms',
    bookings: '/api/bookings',
    today: '/api/today',
    stats: '/api/stats/monthly',
};

async function request(url, method = 'GET', body = null) {
    const opts = {
        method,
        headers: { 'Content-Type': 'application/json' },
    };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(url, opts);
    const data = await res.json();
    if (!res.ok) {
        throw new Error(data.error || '请求失败');
    }
    return data;
}

function formatPrice(fen) {
    if (fen == null) return '¥0.00';
    return '¥' + (fen / 100).toFixed(2);
}

function formatDate(d) {
    return d || '-';
}

function todayStr() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = 'toast ' + type;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3200);
}

function openModal(title, bodyHtml) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = bodyHtml;
    const overlay = document.getElementById('modalOverlay');
    overlay.style.display = 'flex';
    requestAnimationFrame(() => overlay.classList.add('show'));
}

function closeModal() {
    const overlay = document.getElementById('modalOverlay');
    overlay.classList.remove('show');
    setTimeout(() => { overlay.style.display = 'none'; }, 250);
}

document.getElementById('modalOverlay').addEventListener('click', function(e) {
    if (e.target === this) closeModal();
});

function statusTagClass(status) {
    switch (status) {
        case '待入住': return 'pending';
        case '已入住': return 'checkedin';
        case '已离店': return 'checkedout';
        case '已取消': return 'cancelled';
        default: return '';
    }
}

function roomStatusClass(status) {
    switch (status) {
        case '空闲': return 'free';
        case '已预订': return 'booked';
        case '已入住': return 'occupied';
        default: return 'free';
    }
}

function initNavigation() {
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', function(e) {
            e.preventDefault();
            const page = this.dataset.page;
            navigateTo(page);
        });
    });
}

function navigateTo(page) {
    currentPage = page;
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    const active = document.querySelector(`.nav-item[data-page="${page}"]`);
    if (active) active.classList.add('active');

    const titles = { dashboard: '主面板', rooms: '房间管理', bookings: '预订管理', stats: '收入统计' };
    document.getElementById('pageTitle').textContent = titles[page] || '';

    loadPage(page);
}

function loadPage(page) {
    const content = document.getElementById('pageContent');
    content.innerHTML = '<div class="loading-spinner"><div class="spinner"></div><p>加载中...</p></div>';
    document.getElementById('headerActions').innerHTML = '';

    switch (page) {
        case 'dashboard': renderDashboard(); break;
        case 'rooms': renderRooms(); break;
        case 'bookings': renderBookings(); break;
        case 'stats': renderStats(); break;
    }
}

async function renderDashboard() {
    try {
        const today = await request(API.today);
        const rooms = await request(API.rooms);

        const freeCount = rooms.filter(r => r.status === '空闲').length;
        const bookedCount = rooms.filter(r => r.status === '已预订').length;
        const occupiedCount = rooms.filter(r => r.status === '已入住').length;

        let html = '';

        html += '<div class="reminder-grid">';
        html += '<div class="reminder-card arrival">';
        html += '<div class="reminder-header"><h3>🟢 今日到店</h3><span class="reminder-badge">' + today.arrivals.length + ' 位</span></div>';
        html += '<div class="reminder-list">';
        if (today.arrivals.length === 0) {
            html += '<div class="empty-state">今日无到店客人</div>';
        } else {
            today.arrivals.forEach(a => {
                html += '<div class="reminder-item">';
                html += '<div class="reminder-info"><span class="reminder-name">' + escHtml(a.guest_name) + '</span><span class="reminder-detail">' + escHtml(a.room_number) + ' · ' + escHtml(a.room_type) + ' · ' + escHtml(a.guest_phone) + '</span></div>';
                html += '<div class="reminder-actions"><button class="btn btn-primary btn-sm" onclick="doCheckin(' + a.id + ')">确认入住</button></div>';
                html += '</div>';
            });
        }
        html += '</div></div>';

        html += '<div class="reminder-card departure">';
        html += '<div class="reminder-header"><h3>🟡 今日离店</h3><span class="reminder-badge dep">' + today.departures.length + ' 位</span></div>';
        html += '<div class="reminder-list">';
        if (today.departures.length === 0) {
            html += '<div class="empty-state">今日无离店客人</div>';
        } else {
            today.departures.forEach(d => {
                html += '<div class="reminder-item">';
                html += '<div class="reminder-info"><span class="reminder-name">' + escHtml(d.guest_name) + '</span><span class="reminder-detail">' + escHtml(d.room_number) + ' · ' + escHtml(d.room_type) + ' · ' + escHtml(d.actual_price_display) + '</span></div>';
                html += '<div class="reminder-actions"><button class="btn btn-warning btn-sm" onclick="doCheckout(' + d.id + ')">办理离店</button></div>';
                html += '</div>';
            });
        }
        html += '</div></div>';
        html += '</div>';

        html += '<h3 class="section-title">房间概况</h3>';
        html += '<div class="stats-grid">';
        html += '<div class="stat-card"><div class="stat-label">空闲房间</div><div class="stat-value" style="color:var(--color-olive-600)">' + freeCount + '</div><div class="stat-sub">共 ' + rooms.length + ' 间</div></div>';
        html += '<div class="stat-card"><div class="stat-label">已预订 / 已入住</div><div class="stat-value" style="color:var(--color-amber-600)">' + bookedCount + ' / ' + occupiedCount + '</div><div class="stat-sub">当前使用中</div></div>';
        html += '</div>';

        html += '<h3 class="section-title">快捷操作</h3>';
        html += '<div class="quick-actions">';
        html += '<a class="quick-action-btn" onclick="navigateTo(\'rooms\')"><span class="quick-action-icon">🛏️</span><span class="quick-action-label">房间管理</span></a>';
        html += '<a class="quick-action-btn" onclick="showAddBookingModal()"><span class="quick-action-icon">📋</span><span class="quick-action-label">新增预订</span></a>';
        html += '<a class="quick-action-btn" onclick="navigateTo(\'bookings\')"><span class="quick-action-icon">📑</span><span class="quick-action-label">预订列表</span></a>';
        html += '<a class="quick-action-btn" onclick="navigateTo(\'stats\')"><span class="quick-action-icon">💰</span><span class="quick-action-label">收入统计</span></a>';
        html += '</div>';

        document.getElementById('pageContent').innerHTML = html;
    } catch (e) {
        showToast(e.message, 'error');
    }
}

function escHtml(s) {
    if (s == null) return '';
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function renderRooms() {
    try {
        const rooms = await request(API.rooms);
        document.getElementById('headerActions').innerHTML = '<button class="btn btn-primary" onclick="showAddRoomModal()">+ 添加房间</button>';

        let html = '';
        if (rooms.length === 0) {
            html = '<div class="empty-state" style="padding:60px">暂无房间，请点击右上角添加</div>';
        } else {
            html += '<div class="rooms-grid">';
            rooms.forEach(r => {
                const sc = roomStatusClass(r.status);
                html += '<div class="room-card">';
                html += '<div class="room-status-bar ' + sc + '"></div>';
                html += '<div class="room-card-body">';
                html += '<div class="room-number">' + escHtml(r.room_number) + '</div>';
                html += '<div class="room-meta">';
                html += '<span>🏷️ ' + escHtml(r.room_type) + '</span>';
                html += '<span>💰 ' + escHtml(r.base_price_display) + '/晚</span>';
                html += '<span>📌 <span class="room-status-tag ' + sc + '">' + escHtml(r.status) + '</span></span>';
                html += '</div></div>';
                html += '<div class="room-card-actions">';
                html += '<button class="btn btn-secondary btn-xs" onclick="showEditRoomModal(' + r.id + ')">编辑</button>';
                html += '<button class="btn btn-danger btn-xs" onclick="confirmDeleteRoom(' + r.id + ',\'' + escHtml(r.room_number) + '\')">删除</button>';
                html += '</div></div>';
            });
            html += '</div>';
        }

        document.getElementById('pageContent').innerHTML = html;
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function showAddRoomModal() {
    const formHtml = `
        <div class="form-group">
            <label class="form-label">房间号</label>
            <input type="text" id="fRoomNumber" class="form-input" placeholder="例如：101" required>
        </div>
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">房型</label>
                <select id="fRoomType" class="form-select">
                    <option value="大床房">大床房</option>
                    <option value="双床房">双床房</option>
                    <option value="家庭套房">家庭套房</option>
                </select>
            </div>
            <div class="form-group">
                <label class="form-label">基础价格（分）</label>
                <input type="number" id="fBasePrice" class="form-input" placeholder="例如：29900 表示299元" min="1" required>
                <div class="price-hint">1元 = 100分，输入整数</div>
            </div>
        </div>
        <div style="text-align:right;margin-top:8px">
            <button class="btn btn-secondary" onclick="closeModal()" style="margin-right:8px">取消</button>
            <button class="btn btn-primary" onclick="submitAddRoom()">确认添加</button>
        </div>
    `;
    openModal('添加房间', formHtml);
}

async function submitAddRoom() {
    const room_number = document.getElementById('fRoomNumber').value.trim();
    const room_type = document.getElementById('fRoomType').value;
    const base_price = parseInt(document.getElementById('fBasePrice').value);

    if (!room_number) { showToast('请输入房间号', 'error'); return; }
    if (!base_price || base_price <= 0) { showToast('请输入有效的价格', 'error'); return; }

    try {
        await request(API.rooms, 'POST', { room_number, room_type, base_price });
        showToast('房间添加成功');
        closeModal();
        renderRooms();
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function showEditRoomModal(roomId) {
    try {
        const room = await request(API.rooms + '/' + roomId);
        const formHtml = `
            <div class="form-group">
                <label class="form-label">房间号</label>
                <input type="text" id="fRoomNumber" class="form-input" value="${escHtml(room.room_number)}" required>
            </div>
            <div class="form-row">
                <div class="form-group">
                    <label class="form-label">房型</label>
                    <select id="fRoomType" class="form-select">
                        <option value="大床房" ${room.room_type === '大床房' ? 'selected' : ''}>大床房</option>
                        <option value="双床房" ${room.room_type === '双床房' ? 'selected' : ''}>双床房</option>
                        <option value="家庭套房" ${room.room_type === '家庭套房' ? 'selected' : ''}>家庭套房</option>
                    </select>
                </div>
                <div class="form-group">
                    <label class="form-label">基础价格（分）</label>
                    <input type="number" id="fBasePrice" class="form-input" value="${room.base_price}" min="1" required>
                    <div class="price-hint">1元 = 100分，输入整数</div>
                </div>
            </div>
            <div style="text-align:right;margin-top:8px">
                <button class="btn btn-secondary" onclick="closeModal()" style="margin-right:8px">取消</button>
                <button class="btn btn-primary" onclick="submitEditRoom(${roomId})">保存修改</button>
            </div>
        `;
        openModal('编辑房间', formHtml);
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function submitEditRoom(roomId) {
    const room_number = document.getElementById('fRoomNumber').value.trim();
    const room_type = document.getElementById('fRoomType').value;
    const base_price = parseInt(document.getElementById('fBasePrice').value);

    if (!room_number) { showToast('请输入房间号', 'error'); return; }
    if (!base_price || base_price <= 0) { showToast('请输入有效的价格', 'error'); return; }

    try {
        await request(API.rooms + '/' + roomId, 'PUT', { room_number, room_type, base_price });
        showToast('房间更新成功');
        closeModal();
        renderRooms();
    } catch (e) {
        showToast(e.message, 'error');
    }
}

function confirmDeleteRoom(roomId, roomNumber) {
    const html = `
        <div class="confirm-dialog">
            <p>确定要删除房间 <strong>${escHtml(roomNumber)}</strong> 吗？</p>
            <p style="font-size:12px;color:var(--color-gray-500)">关联的历史预订记录也将被删除</p>
            <div class="confirm-actions">
                <button class="btn btn-secondary" onclick="closeModal()">取消</button>
                <button class="btn btn-danger" onclick="submitDeleteRoom(${roomId})">确认删除</button>
            </div>
        </div>
    `;
    openModal('删除房间', html);
}

async function submitDeleteRoom(roomId) {
    try {
        await request(API.rooms + '/' + roomId, 'DELETE');
        showToast('房间已删除');
        closeModal();
        renderRooms();
    } catch (e) {
        showToast(e.message, 'error');
    }
}

let bookingFilter = 'all';

async function renderBookings() {
    try {
        const bookings = await request(API.bookings);
        document.getElementById('headerActions').innerHTML = '<button class="btn btn-primary" onclick="showAddBookingModal()">+ 新增预订</button>';

        let filtered = bookings;
        if (bookingFilter !== 'all') {
            filtered = bookings.filter(b => b.status === bookingFilter);
        }

        let html = '';
        html += '<div class="filter-bar" style="margin-bottom:20px">';
        html += '<label class="form-label" style="margin:0">状态筛选：</label>';
        html += '<select class="form-select" onchange="bookingFilterChanged(this.value)" style="width:160px">';
        html += '<option value="all"' + (bookingFilter === 'all' ? ' selected' : '') + '>全部</option>';
        html += '<option value="待入住"' + (bookingFilter === '待入住' ? ' selected' : '') + '>待入住</option>';
        html += '<option value="已入住"' + (bookingFilter === '已入住' ? ' selected' : '') + '>已入住</option>';
        html += '<option value="已离店"' + (bookingFilter === '已离店' ? ' selected' : '') + '>已离店</option>';
        html += '<option value="已取消"' + (bookingFilter === '已取消' ? ' selected' : '') + '>已取消</option>';
        html += '</select></div>';

        if (filtered.length === 0) {
            html += '<div class="empty-state" style="padding:60px">暂无预订记录</div>';
        } else {
            html += '<div class="card"><div class="table-container"><table class="data-table">';
            html += '<thead><tr><th>客人</th><th>联系方式</th><th>房间</th><th>房型</th><th>入住日期</th><th>离店日期</th><th>实际价格</th><th>状态</th><th>操作</th></tr></thead>';
            html += '<tbody>';
            filtered.forEach(b => {
                const sc = statusTagClass(b.status);
                html += '<tr>';
                html += '<td><strong>' + escHtml(b.guest_name) + '</strong></td>';
                html += '<td>' + escHtml(b.guest_phone) + '</td>';
                html += '<td>' + escHtml(b.room_number) + '</td>';
                html += '<td>' + escHtml(b.room_type) + '</td>';
                html += '<td>' + formatDate(b.check_in_date) + '</td>';
                html += '<td>' + formatDate(b.check_out_date) + '</td>';
                html += '<td>' + escHtml(b.actual_price_display) + '</td>';
                html += '<td><span class="status-tag ' + sc + '">' + escHtml(b.status) + '</span></td>';
                html += '<td style="white-space:nowrap">';

                if (b.status === '待入住') {
                    html += '<button class="btn btn-primary btn-xs" onclick="doCheckin(' + b.id + ')">入住</button> ';
                    html += '<button class="btn btn-secondary btn-xs" onclick="showEditBookingModal(' + b.id + ')">编辑</button> ';
                    html += '<button class="btn btn-danger btn-xs" onclick="doCancelBooking(' + b.id + ')">取消</button>';
                } else if (b.status === '已入住') {
                    html += '<button class="btn btn-warning btn-xs" onclick="doCheckout(' + b.id + ')">离店</button>';
                } else {
                    html += '<button class="btn btn-secondary btn-xs" onclick="showBookingDetail(' + b.id + ')">详情</button>';
                }

                html += '</td></tr>';
            });
            html += '</tbody></table></div></div>';
        }

        document.getElementById('pageContent').innerHTML = html;
    } catch (e) {
        showToast(e.message, 'error');
    }
}

function bookingFilterChanged(val) {
    bookingFilter = val;
    renderBookings();
}

async function showAddBookingModal() {
    try {
        const rooms = await request(API.rooms);
        const today = todayStr();

        let roomOpts = '<option value="">请选择房间</option>';
        rooms.forEach(r => {
            roomOpts += '<option value="' + r.id + '">' + escHtml(r.room_number) + ' - ' + escHtml(r.room_type) + ' (' + escHtml(r.base_price_display) + '/晚)</option>';
        });

        const formHtml = `
            <div class="form-group">
                <label class="form-label">客人姓名</label>
                <input type="text" id="fGuestName" class="form-input" placeholder="请输入客人姓名" required>
            </div>
            <div class="form-group">
                <label class="form-label">联系方式</label>
                <input type="text" id="fGuestPhone" class="form-input" placeholder="手机号码" required>
            </div>
            <div class="form-group">
                <label class="form-label">选择房间</label>
                <select id="fRoomId" class="form-select" onchange="onRoomSelected()" required>${roomOpts}</select>
            </div>
            <div class="form-row">
                <div class="form-group">
                    <label class="form-label">入住日期</label>
                    <input type="date" id="fCheckIn" class="form-input" value="${today}" required>
                </div>
                <div class="form-group">
                    <label class="form-label">离店日期</label>
                    <input type="date" id="fCheckOut" class="form-input" value="${today}" required>
                </div>
            </div>
            <div class="form-group">
                <label class="form-label">实际价格（分）</label>
                <input type="number" id="fActualPrice" class="form-input" placeholder="可优惠，整数分" min="0" required>
                <div class="price-hint" id="fPriceHint">选择房间和日期后自动计算</div>
            </div>
            <div style="text-align:right;margin-top:8px">
                <button class="btn btn-secondary" onclick="closeModal()" style="margin-right:8px">取消</button>
                <button class="btn btn-primary" onclick="submitAddBooking()">确认预订</button>
            </div>
        `;
        openModal('新增预订', formHtml);
    } catch (e) {
        showToast(e.message, 'error');
    }
}

let roomsCache = [];

async function onRoomSelected() {
    if (roomsCache.length === 0) {
        try { roomsCache = await request(API.rooms); } catch(e) {}
    }
    const roomId = document.getElementById('fRoomId').value;
    const checkIn = document.getElementById('fCheckIn').value;
    const checkOut = document.getElementById('fCheckOut').value;

    if (roomId && checkIn && checkOut && checkIn < checkOut) {
        const room = roomsCache.find(r => r.id == roomId);
        if (room) {
            const nights = Math.round((new Date(checkOut) - new Date(checkIn)) / 86400000);
            const suggested = room.base_price * nights;
            document.getElementById('fActualPrice').value = suggested;
            document.getElementById('fPriceHint').textContent = '基础价 ' + nights + ' 晚 = ' + formatPrice(suggested) + '，可修改';
        }
    }
}

async function submitAddBooking() {
    const guest_name = document.getElementById('fGuestName').value.trim();
    const guest_phone = document.getElementById('fGuestPhone').value.trim();
    const room_id = parseInt(document.getElementById('fRoomId').value);
    const check_in_date = document.getElementById('fCheckIn').value;
    const check_out_date = document.getElementById('fCheckOut').value;
    const actual_price = parseInt(document.getElementById('fActualPrice').value);

    if (!guest_name) { showToast('请输入客人姓名', 'error'); return; }
    if (!guest_phone) { showToast('请输入联系方式', 'error'); return; }
    if (!room_id) { showToast('请选择房间', 'error'); return; }
    if (!check_in_date || !check_out_date) { showToast('请选择日期', 'error'); return; }
    if (check_in_date >= check_out_date) { showToast('离店日期必须晚于入住日期', 'error'); return; }
    if (isNaN(actual_price) || actual_price < 0) { showToast('请输入有效价格', 'error'); return; }

    try {
        await request(API.bookings, 'POST', { guest_name, guest_phone, room_id, check_in_date, check_out_date, actual_price });
        showToast('预订创建成功');
        closeModal();
        if (currentPage === 'bookings') renderBookings();
        else if (currentPage === 'dashboard') renderDashboard();
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function doCheckin(bookingId) {
    try {
        await request(API.bookings + '/' + bookingId, 'PUT', { action: 'checkin' });
        showToast('入住确认成功');
        loadPage(currentPage);
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function doCheckout(bookingId) {
    try {
        const booking = await request(API.bookings + '/' + bookingId);
        const html = `
            <div class="confirm-dialog">
                <p>确认办理 <strong>${escHtml(booking.guest_name)}</strong> 离店结账？</p>
                <div style="text-align:left;margin:16px 0;padding:12px;background:var(--color-beige-50);border-radius:var(--radius-sm)">
                    <div class="booking-detail-row"><span class="booking-detail-label">房间</span><span class="booking-detail-value">${escHtml(booking.room_number)} · ${escHtml(booking.room_type)}</span></div>
                    <div class="booking-detail-row"><span class="booking-detail-label">入住</span><span class="booking-detail-value">${formatDate(booking.check_in_date)}</span></div>
                    <div class="booking-detail-row"><span class="booking-detail-label">离店</span><span class="booking-detail-value">${formatDate(booking.check_out_date)}</span></div>
                    <div class="booking-detail-row"><span class="booking-detail-label">应收金额</span><span class="booking-detail-value" style="color:var(--color-olive-700);font-size:16px">${escHtml(booking.actual_price_display)}</span></div>
                </div>
                <div class="confirm-actions">
                    <button class="btn btn-secondary" onclick="closeModal()">取消</button>
                    <button class="btn btn-warning" onclick="confirmCheckout(${bookingId})">确认结账</button>
                </div>
            </div>
        `;
        openModal('离店结账', html);
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function confirmCheckout(bookingId) {
    try {
        await request(API.bookings + '/' + bookingId, 'PUT', { action: 'checkout' });
        showToast('离店结账成功');
        closeModal();
        loadPage(currentPage);
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function doCancelBooking(bookingId) {
    const html = `
        <div class="confirm-dialog">
            <p>确定要取消此预订吗？</p>
            <div class="confirm-actions">
                <button class="btn btn-secondary" onclick="closeModal()">返回</button>
                <button class="btn btn-danger" onclick="confirmCancel(${bookingId})">确认取消</button>
            </div>
        </div>
    `;
    openModal('取消预订', html);
}

async function confirmCancel(bookingId) {
    try {
        await request(API.bookings + '/' + bookingId, 'PUT', { action: 'cancel' });
        showToast('预订已取消');
        closeModal();
        loadPage(currentPage);
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function showEditBookingModal(bookingId) {
    try {
        const booking = await request(API.bookings + '/' + bookingId);
        const rooms = await request(API.rooms);
        roomsCache = rooms;

        let roomOpts = '<option value="">请选择房间</option>';
        rooms.forEach(r => {
            const sel = r.id === booking.room_id ? ' selected' : '';
            roomOpts += '<option value="' + r.id + '"' + sel + '>' + escHtml(r.room_number) + ' - ' + escHtml(r.room_type) + '</option>';
        });

        const formHtml = `
            <div class="form-group">
                <label class="form-label">客人姓名</label>
                <input type="text" id="fGuestName" class="form-input" value="${escHtml(booking.guest_name)}" disabled style="background:var(--color-gray-100)">
            </div>
            <div class="form-group">
                <label class="form-label">选择房间</label>
                <select id="fRoomId" class="form-select">${roomOpts}</select>
            </div>
            <div class="form-row">
                <div class="form-group">
                    <label class="form-label">入住日期</label>
                    <input type="date" id="fCheckIn" class="form-input" value="${booking.check_in_date}">
                </div>
                <div class="form-group">
                    <label class="form-label">离店日期</label>
                    <input type="date" id="fCheckOut" class="form-input" value="${booking.check_out_date}">
                </div>
            </div>
            <div class="form-group">
                <label class="form-label">实际价格（分）</label>
                <input type="number" id="fActualPrice" class="form-input" value="${booking.actual_price}" min="0">
            </div>
            <div style="text-align:right;margin-top:8px">
                <button class="btn btn-secondary" onclick="closeModal()" style="margin-right:8px">取消</button>
                <button class="btn btn-primary" onclick="submitEditBooking(${bookingId})">保存修改</button>
            </div>
        `;
        openModal('编辑预订', formHtml);
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function submitEditBooking(bookingId) {
    const room_id = parseInt(document.getElementById('fRoomId').value);
    const check_in_date = document.getElementById('fCheckIn').value;
    const check_out_date = document.getElementById('fCheckOut').value;
    const actual_price = parseInt(document.getElementById('fActualPrice').value);

    if (!room_id) { showToast('请选择房间', 'error'); return; }
    if (check_in_date >= check_out_date) { showToast('离店日期必须晚于入住日期', 'error'); return; }
    if (isNaN(actual_price) || actual_price < 0) { showToast('请输入有效价格', 'error'); return; }

    try {
        await request(API.bookings + '/' + bookingId, 'PUT', { room_id, check_in_date, check_out_date, actual_price });
        showToast('预订更新成功');
        closeModal();
        loadPage(currentPage);
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function showBookingDetail(bookingId) {
    try {
        const b = await request(API.bookings + '/' + bookingId);
        const html = `
            <div style="padding:4px 0">
                <div class="booking-detail-row"><span class="booking-detail-label">客人</span><span class="booking-detail-value">${escHtml(b.guest_name)}</span></div>
                <div class="booking-detail-row"><span class="booking-detail-label">联系方式</span><span class="booking-detail-value">${escHtml(b.guest_phone)}</span></div>
                <div class="booking-detail-row"><span class="booking-detail-label">房间</span><span class="booking-detail-value">${escHtml(b.room_number)} · ${escHtml(b.room_type)}</span></div>
                <div class="booking-detail-row"><span class="booking-detail-label">入住</span><span class="booking-detail-value">${formatDate(b.check_in_date)}</span></div>
                <div class="booking-detail-row"><span class="booking-detail-label">离店</span><span class="booking-detail-value">${formatDate(b.check_out_date)}</span></div>
                <div class="booking-detail-row"><span class="booking-detail-label">价格</span><span class="booking-detail-value">${escHtml(b.actual_price_display)}</span></div>
                <div class="booking-detail-row"><span class="booking-detail-label">状态</span><span class="booking-detail-value"><span class="status-tag ${statusTagClass(b.status)}">${escHtml(b.status)}</span></span></div>
                <div class="booking-detail-row"><span class="booking-detail-label">创建时间</span><span class="booking-detail-value">${escHtml(b.created_at)}</span></div>
            </div>
        `;
        openModal('预订详情', html);
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function renderStats() {
    try {
        const stats = await request(API.stats);
        const rooms = await request(API.rooms);
        const now = new Date();
        const monthLabel = now.getFullYear() + '年' + (now.getMonth() + 1) + '月';

        const totalRooms = rooms.length;
        const occupiedRooms = rooms.filter(r => r.status === '已入住').length;
        const occupancyRate = totalRooms > 0 ? Math.round(occupiedRooms / totalRooms * 100) : 0;

        let html = '';

        html += '<div class="stats-grid">';
        html += '<div class="stat-card"><div class="stat-label">' + monthLabel + ' 总收入</div><div class="stat-value">' + escHtml(stats.grand_total_display) + '</div><div class="stat-sub">已结账订单合计</div></div>';
        html += '<div class="stat-card"><div class="stat-label">当前入住率</div><div class="stat-value">' + occupancyRate + '%</div><div class="stat-sub">' + occupiedRooms + '/' + totalRooms + ' 间在住</div></div>';
        html += '</div>';

        html += '<div class="card">';
        html += '<div class="card-header"><span class="card-title">按房型收入明细</span><span class="stats-month-label">' + monthLabel + '</span></div>';
        html += '<div class="card-body">';

        if (stats.by_type.length === 0) {
            html += '<div class="empty-state">本月暂无结账收入</div>';
        } else {
            const maxPrice = Math.max(...stats.by_type.map(t => t.total_price), 1);
            html += '<div class="bar-chart">';
            stats.by_type.forEach(t => {
                const pct = Math.round(t.total_price / maxPrice * 100);
                let barClass = 'type-dachuang';
                if (t.room_type === '双床房') barClass = 'type-shuangchuang';
                if (t.room_type === '家庭套房') barClass = 'type-jiating';
                html += '<div class="bar-row">';
                html += '<span class="bar-label">' + escHtml(t.room_type) + '</span>';
                html += '<div class="bar-track"><div class="bar-fill ' + barClass + '" style="width:' + pct + '%"><span class="bar-value">' + escHtml(t.total_price_display) + '</span></div></div>';
                html += '<span class="bar-count">' + t.count + ' 单</span>';
                html += '</div>';
            });
            html += '</div>';
        }

        html += '</div></div>';

        document.getElementById('pageContent').innerHTML = html;

        requestAnimationFrame(() => {
            document.querySelectorAll('.bar-fill').forEach(el => {
                const w = el.style.width;
                el.style.width = '0%';
                requestAnimationFrame(() => { el.style.width = w; });
            });
        });
    } catch (e) {
        showToast(e.message, 'error');
    }
}

function startClock() {
    function tick() {
        const now = new Date();
        const str = now.getFullYear() + '/' +
            String(now.getMonth() + 1).padStart(2, '0') + '/' +
            String(now.getDate()).padStart(2, '0') + ' ' +
            String(now.getHours()).padStart(2, '0') + ':' +
            String(now.getMinutes()).padStart(2, '0') + ':' +
            String(now.getSeconds()).padStart(2, '0');
        const el = document.getElementById('sidebarClock');
        if (el) el.textContent = str;
    }
    tick();
    setInterval(tick, 1000);
}

document.addEventListener('DOMContentLoaded', function() {
    initNavigation();
    startClock();
    navigateTo('dashboard');
});
