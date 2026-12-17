"""Copy an existing JiGo SQLite database to its persistent local location."""

import argparse
from contextlib import closing
import os
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory


def migrate_database(source: Path, destination: Path) -> None:
    source = source.expanduser().resolve(strict=True)
    destination = destination.expanduser().resolve()
    if not source.is_file():
        raise ValueError(f"源数据库不是文件：{source}")
    if destination.exists():
        raise FileExistsError(f"目标已存在：{destination}")

    destination.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".migration-", dir=destination.parent) as staging:
        snapshot = Path(staging) / "snapshot.sqlite"
        with (
            closing(sqlite3.connect(f"{source.as_uri()}?mode=ro", uri=True)) as original,
            closing(sqlite3.connect(snapshot)) as copy,
        ):
            original.backup(copy)
            if copy.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                raise sqlite3.DatabaseError("备份的完整性检查失败。")
        # The staged snapshot and destination share a filesystem. Linking
        # installs the complete file atomically and fails if the path exists.
        os.link(snapshot, destination)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="旧 SQLite 文件")
    parser.add_argument(
        "--destination", type=Path, default=Path(__file__).resolve().parents[4] / "local-data" / "maintenance.sqlite",
        help="目标 SQLite 文件，默认使用项目根目录的 local-data/maintenance.sqlite",
    )
    args = parser.parse_args()
    try:
        migrate_database(args.source, args.destination)
    except (OSError, ValueError, sqlite3.DatabaseError) as error:
        parser.exit(1, f"迁移停止：{error}\n")
    print(f"迁移完成，维护数据库：{args.destination.expanduser().resolve()}")


if __name__ == "__main__":
    main()
