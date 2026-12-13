"""
Chamber Party — Zero-Dependency 3D Industrial Multiplayer Party Server
Python 3.9+ standard library only (HTTP static server + RFC 6455 WebSockets on one port).
"""
import asyncio
import base64
import hashlib
import hmac
import json
import math
import mimetypes
import os
import random
import re
import string
import struct
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
MAX_CLIENTS = 120
MAX_ROOMS = 40
VALID_MODES = ("party", "crusher", "laser", "hotcore", "roulette")
PARTY_SEQUENCE = ["crusher", "laser", "hotcore", "roulette"]

SEC_HEADERS = (
    "X-Content-Type-Options: nosniff\r\n"
    "X-Frame-Options: DENY\r\n"
    "Referrer-Policy: no-referrer\r\n"
    "Content-Security-Policy: default-src 'self'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; img-src 'self' data:;\r\n"
)

ALLOWED_FILES = {
    "/": "index.html",
    "/index.html": "index.html",
    "/style.css": "style.css",
    "/audio.js": "audio.js",
    "/net.js": "net.js",
    "/world3d.js": "world3d.js",
    "/minigames.js": "minigames.js",
    "/game.js": "game.js",
}

ROOMS = {}
CLIENTS = {}


def make_code():
    chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    for _ in range(100):
        code = "".join(random.choice(chars) for _ in range(4))
        if code not in ROOMS:
            return code
    return "".join(random.choice(chars) for _ in range(6))


def encode_ws_frame(text, opcode: int = 0x1) -> bytes:
    payload = text.encode("utf-8") if isinstance(text, str) else text
    length = len(payload)
    header = bytearray([0x80 | opcode])
    if length < 126:
        header.append(length)
    elif length < 65536:
        header.append(126)
        header.extend(struct.pack("!H", length))
    else:
        header.append(127)
        header.extend(struct.pack("!Q", length))
    return bytes(header) + payload


async def read_ws_frame(reader: asyncio.StreamReader):
    hdr = await reader.readexactly(2)
    b1, b2 = hdr[0], hdr[1]
    opcode = b1 & 0x0F
    masked = bool(b2 & 0x80)
    length = b2 & 0x7F
    if length == 126:
        length = struct.unpack("!H", await reader.readexactly(2))[0]
    elif length == 127:
        length = struct.unpack("!Q", await reader.readexactly(8))[0]
    if length > 65536:
        raise ValueError("Frame too large")
    mask_key = await reader.readexactly(4) if masked else b""
    data = await reader.readexactly(length)
    if masked:
        data = bytes(b ^ mask_key[i & 3] for i, b in enumerate(data))
    return opcode, data


class Client:
    def __init__(self, cid: str, writer: asyncio.StreamWriter):
        self.id = cid
        self.writer = writer
        self.name = f"Subj-{cid[-3:]}"
        self.color = "#f59e0b"
        self.room = None
        self.state = None  # [x, y, z, yaw, alive, anim]
        self.alive = True
        self.score = 0
        self.closed = False
        self.failed_pw = 0
        self.pw_lock_until = 0.0
        self.playing = False
        self.msg_window_ts = time.monotonic()
        self.msg_count = 0

    async def send(self, obj: dict):
        if self.closed:
            return
        try:
            self.writer.write(encode_ws_frame(json.dumps(obj, separators=(",", ":"))))
            await self.writer.drain()
        except Exception:
            self.closed = True


class Room:
    def __init__(self, code: str, host: Client, public: bool = False, password: str = ""):
        self.code = code
        self.public = public
        self.password = password.strip()
        self.host_id = host.id
        self.clients = {}
        self.phase = "lobby"  # lobby | playing | intermission | gameover
        self.mode_choice = "party"
        self.round_queue = []
        self.round_index = 0
        self.current_mode = "crusher"
        self.seed = random.randint(1000, 9999999)
        self.elim_order = []
        self.broadcast_task = None
        self.roulette = None

    def roster(self):
        return [
            {
                "id": c.id,
                "name": c.name,
                "color": c.color,
                "score": c.score,
                "alive": c.alive,
                "isHost": c.id == self.host_id,
            }
            for c in self.clients.values()
        ]

    async def broadcast(self, obj: dict, exclude_id: str = None):
        dead = []
        frame = encode_ws_frame(json.dumps(obj, separators=(",", ":")))
        for cid, c in list(self.clients.items()):
            if cid == exclude_id:
                continue
            if c.closed:
                dead.append(cid)
                continue
            try:
                c.writer.write(frame)
            except Exception:
                c.closed = True
                dead.append(cid)
        for cid, c in list(self.clients.items()):
            if cid != exclude_id and not c.closed:
                try:
                    await c.writer.drain()
                except Exception:
                    c.closed = True
                    dead.append(cid)
        for cid in set(dead):
            await self.remove_client(cid)

    async def broadcast_lobby(self):
        await self.broadcast({
            "t": "room",
            "code": self.code,
            "public": self.public,
            "hasPassword": bool(self.password),
            "phase": self.phase,
            "hostId": self.host_id,
            "modeChoice": self.mode_choice,
            "players": self.roster(),
        })

    async def add_client(self, client: Client):
        if len(self.clients) >= 6:
            await client.send({"t": "err", "msg": "Chamber is full (max 6 subjects)."})
            return False
        self.clients[client.id] = client
        client.room = self
        client.score = 0
        await self.broadcast_lobby()
        return True

    async def remove_client(self, cid: str):
        c = self.clients.pop(cid, None)
        if c:
            c.room = None
        if not self.clients:
            if self.broadcast_task:
                self.broadcast_task.cancel()
            ROOMS.pop(self.code, None)
            return
        if self.host_id == cid:
            self.host_id = next(iter(self.clients.keys()))
        if self.phase == "playing":
            await self.check_round_end()
        else:
            await self.broadcast_lobby()

    async def start_match(self):
        for c in self.clients.values():
            c.score = 0
        self.round_queue = list(PARTY_SEQUENCE) if self.mode_choice == "party" else [self.mode_choice]
        self.round_index = 0
        await self.start_next_round()

    async def start_next_round(self):
        if self.round_index >= len(self.round_queue):
            self.phase = "gameover"
            if self.broadcast_task:
                self.broadcast_task.cancel()
            ranked = sorted(self.roster(), key=lambda p: p["score"], reverse=True)
            await self.broadcast({"t": "gameover", "players": ranked})
            return

        self.phase = "playing"
        self.current_mode = self.round_queue[self.round_index]
        self.seed = random.randint(1000, 9999999)
        self.elim_order = []
        for c in self.clients.values():
            c.alive = True
            c.state = None

        holder_id = None
        if self.current_mode == "hotcore" and self.clients:
            holder_id = random.choice(list(self.clients.keys()))

        roulette_init = None
        if self.current_mode == "roulette":
            roulette_init = self._init_roulette_state()

        await self.broadcast({
            "t": "round",
            "mode": self.current_mode,
            "roundNum": self.round_index + 1,
            "totalRounds": len(self.round_queue),
            "seed": self.seed,
            "holderId": holder_id,
            "roulette": roulette_init,
            "players": self.roster(),
        })
        await broadcast_global_stats()

        if self.broadcast_task and not self.broadcast_task.done():
            self.broadcast_task.cancel()
        self.broadcast_task = asyncio.create_task(self._state_loop())

    def _init_roulette_state(self):
        order = list(self.clients.keys())
        random.shuffle(order)
        # 6-chamber voltage rig: 2 live + 4 blank shuffled
        chambers = [1, 1, 0, 0, 0, 0]
        random.shuffle(chambers)
        self.roulette = {
            "order": order,
            "turnIdx": 0,
            "chambers": chambers,
            "peeked": set(),
        }
        return self._public_roulette()

    def _public_roulette(self):
        r = self.roulette
        if not r:
            return None
        alive_order = [cid for cid in r["order"] if cid in self.clients and self.clients[cid].alive]
        if not alive_order:
            return None
        turn_id = alive_order[r["turnIdx"] % len(alive_order)]
        return {
            "turnId": turn_id,
            "liveLeft": sum(r["chambers"]),
            "blankLeft": len(r["chambers"]) - sum(r["chambers"]),
            "totalLeft": len(r["chambers"]),
        }

    async def handle_roulette_action(self, client: Client, action: str, target_id: str = ""):
        if self.phase != "playing" or self.current_mode != "roulette" or not self.roulette:
            return
        pub = self._public_roulette()
        if not pub or pub["turnId"] != client.id:
            return

        r = self.roulette
        if action == "peek":
            if client.id in r["peeked"] or not r["chambers"]:
                return
            r["peeked"].add(client.id)
            is_live = bool(r["chambers"][0])
            await client.send({"t": "rpeek", "live": is_live})
            return

        if not r["chambers"]:
            r["chambers"] = [1, 1, 0, 0, 0, 0]
            random.shuffle(r["chambers"])

        shot_live = bool(r["chambers"].pop(0))
        if not r["chambers"]:
            r["chambers"] = [1, 1, 0, 0, 0, 0]
            random.shuffle(r["chambers"])

        target = self.clients.get(target_id) if action == "target" else client
        if not target or not target.alive:
            target = client

        bonus = False
        if shot_live:
            target.alive = False
            if target.id not in self.elim_order:
                self.elim_order.append(target.id)
            if target.id != client.id:
                client.score += 2
            r["turnIdx"] += 1
        else:
            if target.id == client.id:
                # Brave self-fire on blank -> +1 point & keep turn!
                client.score += 1
                bonus = True
            else:
                r["turnIdx"] += 1

        await self.broadcast({
            "t": "rshot",
            "shooterId": client.id,
            "targetId": target.id,
            "live": shot_live,
            "bonus": bonus,
            "roulette": self._public_roulette(),
            "players": self.roster(),
        })
        await self.check_round_end()

    async def _state_loop(self):
        try:
            while self.phase == "playing" and self.clients:
                await asyncio.sleep(0.05)  # 20Hz compact 3D snapshot
                snap = {}
                for cid, c in list(self.clients.items()):
                    if c.state:
                        snap[cid] = c.state
                if snap:
                    await self.broadcast({"t": "s", "p": snap})
        except asyncio.CancelledError:
            pass

    async def record_elim(self, cid: str):
        c = self.clients.get(cid)
        if not c or not c.alive or self.phase != "playing":
            return
        c.alive = False
        if cid not in self.elim_order:
            self.elim_order.append(cid)
        await self.broadcast({"t": "elim", "id": cid, "name": c.name})
        await self.check_round_end()

    async def check_round_end(self):
        if self.phase != "playing":
            return
        alive = [c for c in self.clients.values() if c.alive]
        total = len(self.clients)
        # End when <= 1 survivor remains (for 2+ players) or 0 alive (for 1 player testing)
        if (total > 1 and len(alive) <= 1) or len(alive) == 0:
            self.phase = "intermission"
            if self.broadcast_task:
                self.broadcast_task.cancel()
            winner = alive[0] if alive else None
            if winner:
                winner.score += 3
            # Award +1 survival point to runner-up
            if len(self.elim_order) >= 1 and total > 1:
                ru = self.clients.get(self.elim_order[-1])
                if ru and ru != winner:
                    ru.score += 1
            self.round_index += 1
            await self.broadcast({
                "t": "roundend",
                "winnerId": winner.id if winner else None,
                "winnerName": winner.name if winner else "Nobody",
                "hasMore": self.round_index < len(self.round_queue),
                "players": sorted(self.roster(), key=lambda p: p["score"], reverse=True),
            })

    async def return_to_lobby(self):
        self.phase = "lobby"
        if self.broadcast_task:
            self.broadcast_task.cancel()
        await self.broadcast_lobby()


async def handle_ws_message(client: Client, msg: dict):
    now = time.monotonic()
    if now - client.msg_window_ts >= 1.0:
        client.msg_window_ts = now
        client.msg_count = 0
    client.msg_count += 1
    if client.msg_count > 65:
        return

    t = msg.get("t")
    if t == "ping":
        await client.send({"t": "pong", "c": msg.get("c", 0)})
        return

    if t == "activity":
        np = bool(msg.get("playing", False))
        if client.playing != np:
            client.playing = np
            await broadcast_global_stats()
        return

    if t == "profile":
        raw_name = str(msg.get("name", "")).strip()
        clean = re.sub(r"[<>&\"'\r\n\t]", "", raw_name)[:16]
        if clean:
            client.name = clean
        color = str(msg.get("color", ""))
        if HEX_COLOR_RE.match(color):
            client.color = color
        if client.room:
            await client.room.broadcast_lobby()
        return

    if t == "create":
        if len(ROOMS) >= MAX_ROOMS:
            await client.send({"t": "err", "msg": "Server room limit reached."})
            return
        if client.room:
            await client.room.remove_client(client.id)
        code = make_code()
        pwd = str(msg.get("password", "")).strip()[:24]
        room = Room(code, client, public=bool(msg.get("public", False)), password=pwd)
        ROOMS[code] = room
        await room.add_client(client)
        return

    if t == "join":
        if now < client.pw_lock_until:
            await client.send({"t": "err", "msg": "Too many wrong passwords. Wait 20s."})
            return
        code = str(msg.get("code", "")).strip().upper()
        pwd = str(msg.get("password", "")).strip()
        room = ROOMS.get(code)
        if not room:
            await client.send({"t": "err", "msg": f"Chamber '{code}' not found."})
            return
        if room.password and not hmac.compare_digest(room.password, pwd):
            client.failed_pw += 1
            if client.failed_pw >= 5:
                client.pw_lock_until = now + 20.0
                client.failed_pw = 0
            await client.send({"t": "err", "needPassword": True, "code": code, "msg": "Incorrect chamber password."})
            return
        client.failed_pw = 0
        if room.phase == "playing":
            await client.send({"t": "err", "msg": "Round currently in progress — try again in a moment."})
            return
        if client.room:
            await client.room.remove_client(client.id)
        await room.add_client(client)
        return

    if t == "quick":
        if client.room:
            await client.room.remove_client(client.id)
        for room in ROOMS.values():
            if room.public and room.phase == "lobby" and len(room.clients) < 6:
                await room.add_client(client)
                return
        code = make_code()
        room = Room(code, client, public=True)
        ROOMS[code] = room
        await room.add_client(client)
        return

    if t == "leave":
        if client.room:
            await client.room.remove_client(client.id)
            await client.send({"t": "left"})
        return

    if t == "config" and client.room and client.room.host_id == client.id:
        mc = str(msg.get("modeChoice", "party"))
        if mc in VALID_MODES:
            client.room.mode_choice = mc
            await client.room.broadcast_lobby()
        return

    if t == "start" and client.room and client.room.host_id == client.id:
        await client.room.start_match()
        return

    if t == "next" and client.room and client.room.host_id == client.id:
        await client.room.start_next_round()
        return

    if t == "lobby" and client.room and client.room.host_id == client.id:
        await client.room.return_to_lobby()
        return

    if t == "u" and client.room and client.room.phase == "playing":
        d = msg.get("d")
        if isinstance(d, list) and len(d) >= 5:
            vals = []
            for v in d[:6]:
                if isinstance(v, (int, float)) and math.isfinite(v):
                    vals.append(max(-5000, min(5000, round(float(v), 2))))
                else:
                    return
            client.state = vals
        return

    if t == "shove" and client.room and client.room.phase == "playing":
        tid = str(msg.get("targetId", ""))[:24]
        try:
            dx = max(-25.0, min(25.0, float(msg.get("dx", 0))))
            dz = max(-25.0, min(25.0, float(msg.get("dz", 0))))
        except Exception:
            return
        await client.room.broadcast({"t": "shove", "fromId": client.id, "targetId": tid, "dx": dx, "dz": dz}, exclude_id=client.id)
        return

    if t == "tag" and client.room and client.room.phase == "playing":
        tid = str(msg.get("targetId", ""))[:24]
        if tid in client.room.clients:
            await client.room.broadcast({"t": "tag", "holderId": tid})
        return

    if t == "elim" and client.room and client.room.phase == "playing":
        await client.room.record_elim(client.id)
        return

    if t == "raction" and client.room and client.room.phase == "playing":
        await client.room.handle_roulette_action(client, str(msg.get("action", "")), str(msg.get("targetId", "")))
        return


def get_live_stats():
    playing = sum(1 for c in CLIENTS.values() if not c.closed and (c.playing or (c.room and c.room.phase == "playing")))
    return {"t": "stats", "online": len(CLIENTS), "playing": playing, "rooms": len(ROOMS)}


async def broadcast_global_stats():
    frame = encode_ws_frame(json.dumps(get_live_stats(), separators=(",", ":")))
    for c in list(CLIENTS.values()):
        if c.closed:
            continue
        try:
            c.writer.write(frame)
        except Exception:
            c.closed = True
    for c in list(CLIENTS.values()):
        if not c.closed:
            try:
                await c.writer.drain()
            except Exception:
                c.closed = True


async def handle_http_or_ws(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
    try:
        raw_head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=10.0)
    except Exception:
        writer.close()
        return

    lines = raw_head.decode("latin1", errors="ignore").split("\r\n")
    if not lines or " " not in lines[0]:
        writer.close()
        return
    parts = lines[0].split(" ")
    method, raw_path = parts[0], parts[1]
    path = raw_path.split("?", 1)[0]

    headers = {}
    for line in lines[1:]:
        if ":" in line:
            k, v = line.split(":", 1)
            headers[k.strip().lower()] = v.strip()

    if headers.get("upgrade", "").lower() == "websocket" and "sec-websocket-key" in headers:
        if len(CLIENTS) >= MAX_CLIENTS:
            writer.write(b"HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n")
            await writer.drain(); writer.close(); return
        accept = base64.b64encode(hashlib.sha1((headers["sec-websocket-key"] + WS_MAGIC).encode("utf-8")).digest()).decode("ascii")
        writer.write((
            "HTTP/1.1 101 Switching Protocols\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
        ).encode("ascii"))
        await writer.drain()

        cid = "s_" + "".join(random.choice(string.ascii_lowercase + string.digits) for _ in range(6))
        client = Client(cid, writer)
        CLIENTS[cid] = client
        st = get_live_stats()
        await client.send({"t": "welcome", "id": cid, "online": st["online"], "playing": st["playing"], "rooms": st["rooms"]})
        await broadcast_global_stats()
        try:
            while not client.closed:
                opcode, payload = await read_ws_frame(reader)
                if opcode == 0x8:
                    break
                if opcode == 0x9:
                    writer.write(encode_ws_frame(payload, opcode=0xA))
                    await writer.drain()
                    continue
                if opcode == 0x1:
                    try:
                        msg = json.loads(payload.decode("utf-8"))
                    except Exception:
                        continue
                    await handle_ws_message(client, msg)
        except Exception:
            pass
        finally:
            client.closed = True
            CLIENTS.pop(cid, None)
            if client.room:
                await client.room.remove_client(cid)
            await broadcast_global_stats()
            try:
                writer.close()
            except Exception:
                pass
        return

    if path == "/health":
        st = get_live_stats()
        body = json.dumps({"ok": True, "online": st["online"], "playing": st["playing"], "rooms": st["rooms"]}).encode("utf-8")
        writer.write((
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n"
            f"Content-Length: {len(body)}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"
        ).encode("ascii") + body)
        await writer.drain(); writer.close(); return

    if method in ("GET", "HEAD") and path in ALLOWED_FILES:
        file_path = ROOT / ALLOWED_FILES[path]
        if file_path.is_file():
            data = file_path.read_bytes()
            ctype, _ = mimetypes.guess_type(str(file_path))
            ctype = ctype or "application/octet-stream"
            if ctype.startswith("text/") or ctype == "application/javascript":
                ctype += "; charset=utf-8"
            head = (
                "HTTP/1.1 200 OK\r\n"
                f"Content-Type: {ctype}\r\n"
                f"Content-Length: {len(data)}\r\n"
                "Cache-Control: no-cache\r\n"
                f"{SEC_HEADERS}"
                "Connection: close\r\n\r\n"
            ).encode("ascii")
            writer.write(head + (b"" if method == "HEAD" else data))
            await writer.drain(); writer.close(); return

    body = b"404 Not Found"
    writer.write(f"HTTP/1.1 404 Not Found\r\nContent-Length: {len(body)}\r\nConnection: close\r\n\r\n".encode("ascii") + body)
    await writer.drain(); writer.close()


async def main():
    port = int(os.environ.get("PORT", "8080"))
    host = os.environ.get("HOST", "0.0.0.0")
    server = await asyncio.start_server(handle_http_or_ws, host, port)
    print(f"Chamber Party 3D server running at http://localhost:{port}")
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nServer stopped.")
