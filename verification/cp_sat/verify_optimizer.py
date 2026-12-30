"""JSONを受け取り、CP-SATで最大スコアと編成を求める"""

import json
import sys
from typing import Any

from model import verify_optimizer


def verify_json(text: str) -> int:
    """1件の結果をすぐに返し、入力エラーが次の検証に影響しないようにする。"""
    try:
        payload: Any = json.loads(text)
        result = verify_optimizer(payload)
    except (json.JSONDecodeError, OSError, TypeError, ValueError) as error:
        print(json.dumps({"status": "invalid_input", "message": str(error)}, ensure_ascii=False), flush=True)
        return 2

    print(json.dumps(result, ensure_ascii=False, sort_keys=True), flush=True)
    if result["status"] == "optimal":
        return 0
    return 1


def main() -> int:
    """通常は複数行のJSONを1件、マトリクス検証では改行区切りで1件ずつ処理する。"""
    if sys.argv[1:] == ["--stream"]:
        for line in sys.stdin:
            verify_json(line)
        return 0
    return verify_json(sys.stdin.read())


if __name__ == "__main__":
    sys.exit(main())
