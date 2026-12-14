from __future__ import annotations

import argparse
import hashlib
import json
import math
import mimetypes
import os
import re
import sqlite3
import urllib.error
import urllib.request
import uuid
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from contextlib import contextmanager


PROJECT_DIR = Path(__file__).resolve().parents[1]
GUI_DIR = PROJECT_DIR / "gui"
DATA_DIR = Path(os.environ.get("KNOWLEDGE_DATA_DIR", str(PROJECT_DIR / "data"))).expanduser().resolve()
DB_PATH = DATA_DIR / "knowledge.db"
OLLAMA_URL = os.environ.get("KNOWLEDGE_OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
CHAT_MODEL = os.environ.get("KNOWLEDGE_CHAT_MODEL", "llama3.1:8b")
EMBED_MODEL = os.environ.get("KNOWLEDGE_EMBED_MODEL", "nomic-embed-text:latest")
API_VERSION = 3

PLACEHOLDER_CATEGORIES = {"", "その他", "未分類", "不明", "other", "others", "unknown"}
TAXONOMY_RULES = (
    (("コンピュータビジョン", "画像認識", "視覚認識"), "情報科学", "コンピュータサイエンス"),
    (("コンピュータサイエンス", "計算機科学"), "情報科学", "コンピュータサイエンス"),
    (("生物", "遺伝", "細胞", "生態", "植物", "動物", "進化"), "自然科学", "生物学"),
    (("物理", "力学", "量子", "電磁気", "熱力学"), "自然科学", "物理学"),
    (("化学", "有機化学", "無機化学", "生化学"), "自然科学", "化学"),
    (("天文", "宇宙", "地質", "地学", "気象"), "自然科学", "地球・宇宙科学"),
    (("医学", "医療", "看護", "公衆衛生", "薬学", "解剖"), "医学・健康", "医学"),
    (("数学", "代数", "幾何", "微分", "積分", "確率"), "数学", "数学"),
    (("統計", "回帰", "分散", "共分散", "データ分析"), "データ", "統計学"),
    (("プログラミング", "ソフトウェア", "フロントエンド", "バックエンド", "web開発"), "エンジニアリング", "ソフトウェア開発"),
    (("文学", "哲学", "歴史", "言語学", "宗教"), "人文", "人文科学"),
    (("経済", "政治", "法律", "法学", "社会学", "心理学", "教育学"), "社会科学", "社会科学"),
)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def connect_db():
    connection = sqlite3.connect(DB_PATH, timeout=15)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA journal_mode = WAL")
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def initialize_database() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with connect_db() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS knowledge_nodes (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                category TEXT NOT NULL,
                subcategory TEXT NOT NULL,
                current_rank INTEGER NOT NULL CHECK(current_rank BETWEEN 1 AND 5),
                target_rank INTEGER NOT NULL CHECK(target_rank BETWEEN 1 AND 5),
                direction_json TEXT NOT NULL,
                color TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS embeddings (
                node_id TEXT NOT NULL,
                model TEXT NOT NULL,
                input_hash TEXT NOT NULL,
                vector_json TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY(node_id, model),
                FOREIGN KEY(node_id) REFERENCES knowledge_nodes(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS classification_proposals (
                id TEXT PRIMARY KEY,
                node_name TEXT NOT NULL,
                proposed_category TEXT NOT NULL,
                proposed_subcategory TEXT NOT NULL,
                confidence REAL NOT NULL,
                reason TEXT NOT NULL,
                relations_json TEXT NOT NULL,
                status TEXT NOT NULL,
                raw_response TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS snapshots (
                id TEXT PRIMARY KEY,
                reason TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS app_settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            """
        )


def json_request(url: str, payload: dict[str, Any] | None = None, timeout: int = 8) -> Any:
    data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    request = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))


def ollama_models() -> list[str]:
    try:
        result = json_request(f"{OLLAMA_URL}/api/tags", timeout=3)
        return [model.get("name", "") for model in result.get("models", []) if model.get("name")]
    except (OSError, urllib.error.URLError, ValueError):
        return []


def embedding_text(item: dict[str, Any]) -> str:
    return "\n".join(
        [
            f"名称: {item.get('name', '')}",
            f"説明: {item.get('description', '')}",
            f"ジャンル: {item.get('category', '')}",
            f"中分類: {item.get('subcategory', '')}",
        ]
    )


def create_embedding(text: str) -> list[float]:
    try:
        result = json_request(f"{OLLAMA_URL}/api/embed", {"model": EMBED_MODEL, "input": text}, timeout=90)
        embeddings = result.get("embeddings") or []
        if embeddings:
            return [float(value) for value in embeddings[0]]
    except (OSError, urllib.error.URLError, ValueError, TypeError):
        pass
    result = json_request(f"{OLLAMA_URL}/api/embeddings", {"model": EMBED_MODEL, "prompt": text}, timeout=90)
    return [float(value) for value in result.get("embedding", [])]


def cosine_similarity(left: list[float], right: list[float]) -> float:
    if not left or not right or len(left) != len(right):
        return 0.0
    dot = sum(a * b for a, b in zip(left, right))
    left_norm = math.sqrt(sum(value * value for value in left))
    right_norm = math.sqrt(sum(value * value for value in right))
    return dot / (left_norm * right_norm) if left_norm and right_norm else 0.0


def non_placeholder(value: Any) -> str:
    text = str(value or "").strip()
    return "" if text.casefold() in PLACEHOLDER_CATEGORIES else text


def normalized_label(value: Any) -> str:
    return re.sub(r"[\s・･\-‐‑–—_]", "", str(value or "")).casefold()


def taxonomy_guardrail(name: str, description: str) -> tuple[str, str] | None:
    text = normalized_label(f"{name} {description}")
    for keywords, category, subcategory in TAXONOMY_RULES:
        if any(normalized_label(keyword) in text for keyword in keywords):
            if category == "自然科学":
                if any(keyword in text for keyword in ("物理", "力学", "量子", "電磁気", "熱力学")):
                    subcategory = "物理学"
                elif any(keyword in text for keyword in ("化学", "有機化学", "無機化学", "生化学")):
                    subcategory = "化学"
                elif any(keyword in text for keyword in ("天文", "宇宙", "地質", "地学", "気象")):
                    subcategory = "地球・宇宙科学"
                else:
                    subcategory = "生物学"
            return category, subcategory
    return None


def stored_or_new_embedding(connection: sqlite3.Connection, item: dict[str, Any]) -> list[float]:
    text = embedding_text(item)
    input_hash = hashlib.sha256(text.encode("utf-8")).hexdigest()
    row = connection.execute(
        "SELECT input_hash, vector_json FROM embeddings WHERE node_id = ? AND model = ?",
        (item["id"], EMBED_MODEL),
    ).fetchone()
    if row and row["input_hash"] == input_hash:
        return json.loads(row["vector_json"])
    vector = create_embedding(text)
    connection.execute(
        """
        INSERT INTO embeddings(node_id, model, input_hash, vector_json, updated_at)
        VALUES(?, ?, ?, ?, ?)
        ON CONFLICT(node_id, model) DO UPDATE SET
          input_hash=excluded.input_hash,
          vector_json=excluded.vector_json,
          updated_at=excluded.updated_at
        """,
        (item["id"], EMBED_MODEL, input_hash, json.dumps(vector), now_iso()),
    )
    return vector


def row_to_item(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "description": row["description"],
        "category": row["category"],
        "subcategory": row["subcategory"],
        "currentRank": row["current_rank"],
        "targetRank": row["target_rank"],
        "direction": json.loads(row["direction_json"]),
        "color": row["color"],
    }


def load_nodes(connection: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = connection.execute("SELECT * FROM knowledge_nodes ORDER BY created_at, id").fetchall()
    return [row_to_item(row) for row in rows]


def validate_item(item: dict[str, Any]) -> dict[str, Any]:
    name = str(item.get("name", "")).strip()
    category = str(item.get("category", "その他")).strip() or "その他"
    subcategory = str(item.get("subcategory", "その他")).strip() or "その他"
    current_rank = int(item.get("currentRank", 1))
    target_rank = int(item.get("targetRank", current_rank))
    direction = item.get("direction") or [0, 1, 0]
    if not name or current_rank not in range(1, 6) or target_rank not in range(1, 6):
        raise ValueError("知識項目の入力形式が正しくありません。")
    if not isinstance(direction, list) or len(direction) != 3:
        direction = [0, 1, 0]
    return {
        "id": str(item.get("id") or uuid.uuid4()),
        "name": name,
        "description": str(item.get("description", "")).strip(),
        "category": category,
        "subcategory": subcategory,
        "currentRank": current_rank,
        "targetRank": target_rank,
        "direction": [float(value) for value in direction],
        "color": str(item.get("color", "#e6edf7")),
    }


def sync_nodes(raw_items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    normalized = [validate_item(item) for item in raw_items]
    timestamp = now_iso()
    with connect_db() as connection:
        previous = load_nodes(connection)
        connection.execute(
            "INSERT INTO snapshots(id, reason, payload_json, created_at) VALUES(?, ?, ?, ?)",
            (str(uuid.uuid4()), "sync", json.dumps(previous, ensure_ascii=False), timestamp),
        )
        current_ids = {item["id"] for item in normalized}
        if current_ids:
            placeholders = ",".join("?" for _ in current_ids)
            connection.execute(f"DELETE FROM knowledge_nodes WHERE id NOT IN ({placeholders})", tuple(current_ids))
        else:
            connection.execute("DELETE FROM knowledge_nodes")
        for item in normalized:
            connection.execute(
                """
                INSERT INTO knowledge_nodes(
                  id, name, description, category, subcategory, current_rank, target_rank,
                  direction_json, color, created_at, updated_at
                ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                  name=excluded.name,
                  description=excluded.description,
                  category=excluded.category,
                  subcategory=excluded.subcategory,
                  current_rank=excluded.current_rank,
                  target_rank=excluded.target_rank,
                  direction_json=excluded.direction_json,
                  color=excluded.color,
                  updated_at=excluded.updated_at
                """,
                (
                    item["id"], item["name"], item["description"], item["category"], item["subcategory"],
                    item["currentRank"], item["targetRank"], json.dumps(item["direction"]), item["color"],
                    timestamp, timestamp,
                ),
            )
    return normalized


def fallback_proposal(payload: dict[str, Any], nodes: list[dict[str, Any]]) -> dict[str, Any]:
    guardrail = taxonomy_guardrail(str(payload.get("name", "")), str(payload.get("description", "")))
    category_hint = non_placeholder(payload.get("category"))
    subcategory_hint = non_placeholder(payload.get("subcategory"))
    if guardrail:
        category, subcategory = guardrail
        confidence = 0.78
        reason = "分野名の意味に基づく分類規則で確認しました。"
    elif category_hint:
        category = category_hint
        subcategory = subcategory_hint or category_hint
        confidence = 0.58
        reason = "入力された分野を尊重し、新しい分類として提案しました。"
    else:
        category = str(payload.get("name") or "新しい分野").strip()
        subcategory = subcategory_hint or category
        confidence = 0.45
        reason = "既存分類へ無理に当てはめず、新しい分野として提案しました。"
    return {
        "category": category,
        "subcategory": subcategory,
        "confidence": confidence,
        "reason": reason,
        "description": str(payload.get("description") or ""),
        "relations": [],
    }


def propose_classification(payload: dict[str, Any]) -> dict[str, Any]:
    name = str(payload.get("name", "")).strip()
    if not name:
        raise ValueError("項目名を入力してください。")
    candidate = {
        "id": "__candidate__",
        "name": name,
        "description": str(payload.get("description", "")).strip(),
        "category": non_placeholder(payload.get("category")),
        "subcategory": non_placeholder(payload.get("subcategory")),
    }
    with connect_db() as connection:
        nodes = load_nodes(connection)
        neighbors: list[dict[str, Any]] = []
        try:
            candidate_vector = create_embedding(embedding_text(candidate))
            for node in nodes:
                vector = stored_or_new_embedding(connection, node)
                neighbors.append({**node, "similarity": cosine_similarity(candidate_vector, vector)})
            neighbors.sort(key=lambda item: item["similarity"], reverse=True)
            neighbors = neighbors[:6]
            connection.commit()
        except (OSError, urllib.error.URLError, ValueError, TypeError):
            neighbors = []

        existing_paths = sorted({f"{node['category']} > {node['subcategory']}" for node in nodes})
        compact_neighbors = [
            {
                "name": item["name"],
                "category": item["category"],
                "subcategory": item["subcategory"],
                "similarity": round(item["similarity"], 3),
            }
            for item in neighbors
        ]
        guardrail = taxonomy_guardrail(candidate["name"], candidate["description"])
        prompt = f"""
あなたは個人用知識グラフの分類専門家です。新しい知識項目に、意味として自然な階層を1件提案してください。

分類の定義:
- category は広い学問領域・実務領域です（例: 自然科学、社会科学、数学、情報技術、芸術）。
- subcategory は、その下の具体的な分野です（例: 生物学、経済学、線形代数、Web開発、音楽理論）。
- 既存ジャンルが意味的に適切な場合だけ再利用してください。
- 適切な既存ジャンルがなければ、必ず分かりやすい新規ジャンルを作ってください。
- 「その他」「未分類」「不明」は使用禁止です。
- 類似した既存項目は関係候補であり、分類先ではありません。
- 入力欄の category と subcategory はユーザーのヒントであり、空の場合は無視します。

新規項目:
{json.dumps(candidate, ensure_ascii=False)}

再利用できる既存分類（適切でなければ使わない）:
{json.dumps(existing_paths, ensure_ascii=False)}

例:
- 生物学 → 自然科学 > 生物学
- 遺伝学 → 自然科学 > 生物学
- 回帰分析 → データ > 統計学
- 日本文学 → 人文 > 文学
- サッカー戦術 → スポーツ > サッカー

次のJSONだけを返してください。
{{
  "category": "既存または新しい広いジャンル名",
  "subcategory": "既存または新しい中分類名",
  "confidence": 0.0,
  "reason": "短い日本語の理由",
  "description": "入力説明が空の場合だけ補った短い説明"
}}
""".strip()
        raw_response = ""
        try:
            response = json_request(
                f"{OLLAMA_URL}/api/chat",
                {
                    "model": CHAT_MODEL,
                    "stream": False,
                    "format": "json",
                    "messages": [
                        {"role": "system", "content": "有効なJSONだけを返してください。"},
                        {"role": "user", "content": prompt},
                    ],
                    "options": {"temperature": 0.2},
                },
                timeout=180,
            )
            raw_response = str(response.get("message", {}).get("content", ""))
            proposal = json.loads(raw_response)
            proposed_category = non_placeholder(proposal.get("category"))
            proposed_subcategory = non_placeholder(proposal.get("subcategory"))
            if guardrail:
                proposed_category, proposed_subcategory = guardrail
            if not proposed_category:
                raise ValueError("LLMが有効なジャンルを返しませんでした。")
            proposal = {
                "category": proposed_category,
                "subcategory": proposed_subcategory or candidate["subcategory"] or proposed_category,
                "confidence": max(0.0, min(1.0, float(proposal.get("confidence", 0.5)))),
                "reason": str(proposal.get("reason") or "ローカルLLMによる分類候補です。"),
                "description": str(proposal.get("description") or candidate["description"]),
                "relations": [],
            }
        except (OSError, urllib.error.URLError, ValueError, TypeError, json.JSONDecodeError):
            proposal = fallback_proposal(candidate, nodes)

        relation_neighbors = [
            item for item in neighbors
            if item["similarity"] >= 0.70
            and item["category"] == proposal["category"]
        ][:3]
        proposal["relations"] = [
            {
                "target_name": item["name"],
                "type": "related_to",
                "confidence": round(item["similarity"], 3),
            }
            for item in relation_neighbors
        ]
        compact_relation_neighbors = [
            {
                "name": item["name"],
                "category": item["category"],
                "subcategory": item["subcategory"],
                "similarity": round(item["similarity"], 3),
            }
            for item in relation_neighbors
        ]

        proposal_id = str(uuid.uuid4())
        connection.execute(
            """
            INSERT INTO classification_proposals(
              id, node_name, proposed_category, proposed_subcategory, confidence,
              reason, relations_json, status, raw_response, created_at
            ) VALUES(?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
            """,
            (
                proposal_id, name, proposal["category"], proposal["subcategory"], proposal["confidence"],
                proposal["reason"], json.dumps(proposal["relations"], ensure_ascii=False), raw_response, now_iso(),
            ),
        )
        proposal["id"] = proposal_id
        proposal["neighbors"] = compact_relation_neighbors
        proposal["isNewCategory"] = proposal["category"] not in {node["category"] for node in nodes}
        proposal["model"] = CHAT_MODEL if raw_response else "embedding-fallback"
        return proposal


def propose_world_update() -> dict[str, Any]:
    with connect_db() as connection:
        nodes = load_nodes(connection)
    if not nodes:
        return {"analyzedCount": 0, "changes": [], "model": CHAT_MODEL}

    compact_nodes = [
        {
            "id": node["id"],
            "name": node["name"],
            "description": node["description"],
            "current_category": node["category"],
            "current_subcategory": node["subcategory"],
        }
        for node in nodes
    ]
    prompt = f"""
あなたは個人用知識グラフ全体を整理する分類専門家です。
登録済み項目を一度に見直し、各項目の category と subcategory を提案してください。

規則:
- category は広い学問・実務領域です。
- subcategory は具体的な分野、または一覧内に存在する自然な上位概念です。
- 一覧に広い概念がある場合、その配下となる項目の subcategory にはその概念名を優先できます。
- 「その他」「未分類」「不明」は使用禁止です。
- 無理に現在の分類を維持する必要はありませんが、意味のない変更もしないでください。
- コンピュータビジョンは、コンピュータサイエンスが存在するならその配下に置きます。
- サルトルやニーチェは、哲学が存在するなら哲学の配下に置きます。
- IDと項目数を変えず、全項目を1回ずつ返してください。

登録済み項目:
{json.dumps(compact_nodes, ensure_ascii=False)}

次のJSONだけを返してください。
{{
  "items": [
    {{
      "id": "入力と同じID",
      "category": "広いジャンル名",
      "subcategory": "具体的分野または親概念名",
      "confidence": 0.0,
      "reason": "変更または維持する短い理由"
    }}
  ]
}}
""".strip()

    update_model = CHAT_MODEL
    warning = ""
    try:
        response = json_request(
            f"{OLLAMA_URL}/api/chat",
            {
                "model": CHAT_MODEL,
                "stream": False,
                "format": "json",
                "messages": [
                    {"role": "system", "content": "入力された全項目を整理し、有効なJSONだけを返してください。"},
                    {"role": "user", "content": prompt},
                ],
                "options": {"temperature": 0.1},
            },
            timeout=300,
        )
        raw_response = str(response.get("message", {}).get("content", ""))
        decoded = json.loads(raw_response)
        raw_items = decoded.get("items") if isinstance(decoded, dict) else None
        if not isinstance(raw_items, list):
            raise ValueError("LLMが更新候補の一覧を返しませんでした。")
    except (OSError, urllib.error.URLError, ValueError, TypeError, json.JSONDecodeError):
        raw_items = []
        update_model = "local-rule-fallback"
        warning = "Ollamaで推論できなかったため、ローカル分類規則で候補を作成しました。"

    proposals_by_id = {
        str(item.get("id")): item
        for item in raw_items
        if isinstance(item, dict) and item.get("id")
    }
    all_names = {node["name"] for node in nodes}
    computer_science_name = next(
        (name for name in all_names if normalized_label(name) in {"コンピュータサイエンス", "計算機科学"}),
        "",
    )
    changes: list[dict[str, Any]] = []
    for node in nodes:
        raw = proposals_by_id.get(node["id"], {})
        category = non_placeholder(raw.get("category"))
        subcategory = non_placeholder(raw.get("subcategory"))
        guardrail = taxonomy_guardrail(node["name"], node["description"])
        if guardrail:
            category, guarded_subcategory = guardrail
            subcategory = guarded_subcategory
        if "コンピュータビジョン" in normalized_label(node["name"]) and computer_science_name:
            category, subcategory = "情報科学", computer_science_name
        if node["name"] in {"サルトル", "ニーチェ"} and "哲学" in all_names:
            category, subcategory = "人文", "哲学"
        category = category or node["category"]
        subcategory = subcategory or node["subcategory"] or category
        if category == node["category"] and subcategory == node["subcategory"]:
            continue
        try:
            confidence = max(0.0, min(1.0, float(raw.get("confidence", 0.7))))
        except (TypeError, ValueError):
            confidence = 0.7
        changes.append(
            {
                "id": node["id"],
                "name": node["name"],
                "fromCategory": node["category"],
                "fromSubcategory": node["subcategory"],
                "category": category,
                "subcategory": subcategory,
                "confidence": confidence,
                "reason": str(raw.get("reason") or "知識世界全体との関係から見直しました。"),
            }
        )
    return {
        "analyzedCount": len(nodes),
        "changes": changes,
        "model": update_model,
        "warning": warning,
    }


class KnowledgeRequestHandler(BaseHTTPRequestHandler):
    server_version = "KnowledgeWorld/0.2"

    def log_message(self, format_string: str, *args: Any) -> None:
        print(f"[{self.log_date_time_string()}] {format_string % args}")

    def send_json(self, status: int, payload: Any) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_json(self) -> Any:
        length = int(self.headers.get("Content-Length", "0"))
        if length > 2_000_000:
            raise ValueError("リクエストが大きすぎます。")
        return json.loads(self.rfile.read(length).decode("utf-8")) if length else {}

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Allow", "GET, POST, OPTIONS")
        self.end_headers()

    def do_GET(self) -> None:
        try:
            if self.path == "/api/health":
                models = ollama_models()
                self.send_json(
                    200,
                    {
                        "status": "ok",
                        "apiVersion": API_VERSION,
                        "database": True,
                        "ollama": bool(models),
                        "chatModel": CHAT_MODEL,
                        "embeddingModel": EMBED_MODEL,
                        "chatModelInstalled": CHAT_MODEL in models,
                        "embeddingModelInstalled": EMBED_MODEL in models or EMBED_MODEL.replace(":latest", "") in models,
                    },
                )
                return
            if self.path == "/api/nodes":
                with connect_db() as connection:
                    self.send_json(200, {"items": load_nodes(connection)})
                return
            self.serve_static()
        except Exception as error:
            self.send_json(500, {"error": str(error)})

    def do_POST(self) -> None:
        try:
            payload = self.read_json()
            if self.path == "/api/nodes/sync":
                raw_items = payload.get("items") if isinstance(payload, dict) else None
                if not isinstance(raw_items, list):
                    raise ValueError("itemsは配列で指定してください。")
                self.send_json(200, {"items": sync_nodes(raw_items), "saved": True})
                return
            if self.path == "/api/classification/propose":
                self.send_json(200, propose_classification(payload))
                return
            if self.path == "/api/world/reanalyze":
                self.send_json(200, propose_world_update())
                return
            self.send_json(404, {"error": "APIが見つかりません。"})
        except ValueError as error:
            self.send_json(400, {"error": str(error)})
        except Exception as error:
            self.send_json(500, {"error": str(error)})

    def serve_static(self) -> None:
        request_path = self.path.split("?", 1)[0]
        relative = "index.html" if request_path in ("", "/") else request_path.lstrip("/")
        target = (GUI_DIR / relative).resolve()
        gui_root = GUI_DIR.resolve()
        if gui_root not in target.parents and target != gui_root:
            self.send_error(403)
            return
        if not target.is_file():
            self.send_error(404)
            return
        content = target.read_bytes()
        content_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        if target.suffix in {".js", ".css", ".html"}:
            content_type = f"{content_type}; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(content)


def main() -> None:
    parser = argparse.ArgumentParser(description="能力可視化エンベディング ローカルサーバー")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", default=4173, type=int)
    args = parser.parse_args()
    if args.host not in {"127.0.0.1", "localhost"}:
        raise SystemExit("安全のためローカルホストだけで起動できます。")
    initialize_database()
    server = ThreadingHTTPServer((args.host, args.port), KnowledgeRequestHandler)
    print(f"知識世界を http://{args.host}:{args.port} で起動しました。")
    print(f"データベース: {DB_PATH}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n終了します。")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
