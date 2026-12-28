#!/usr/bin/env python3
"""Lists ClickHouse backups stored under an S3 bucket and prefix.

Aggregates objects per top-level backup directory under the prefix using ListObjectsV2,
printing backup name, file count, total size, and latest modification timestamp.

Reads credentials from S3_EFFECTIVE_ACCESS_KEY and S3_EFFECTIVE_SECRET_KEY.

Usage:
    S3_EFFECTIVE_ACCESS_KEY=rustfsadmin S3_EFFECTIVE_SECRET_KEY=rustfsadmin \\
      python3 ./scripts/subs/backup/s3_list_backups.py \\
      --endpoint http://127.0.0.1:9100 --bucket clickhouse-backups --prefix backups --region us-east-1
"""

import argparse
from dataclasses import dataclass
import os
import sys
from typing import Dict
import xml.etree.ElementTree as ET

from s3_sigv4_request import send_s3_request
from s3_url_style import UrlStyle


@dataclass
class BackupSummary:
    """Aggregated metadata for a single backup directory in S3."""

    name: str
    file_count: int = 0
    total_bytes: int = 0
    last_modified: str = ""


def _strip_xml_namespace(tag: str) -> str:
    """Removes the XML namespace prefix from an ElementTree tag."""
    if "}" in tag:
        return tag.split("}", 1)[1]
    return tag


def _format_bytes(size_bytes: int) -> str:
    """Formats a byte count into a compact human-readable unit."""
    units = ["B", "KiB", "MiB", "GiB", "TiB"]
    value = float(size_bytes)
    for unit in units:
        if value < 1024.0 or unit == units[-1]:
            if unit == "B":
                return f"{int(value)} {unit}"
            return f"{value:.1f} {unit}"
        value /= 1024.0
    return f"{size_bytes} B"


def _parse_list_page(
    xml_bytes: bytes,
    normalized_prefix: str,
    summaries: Dict[str, BackupSummary],
) -> str:
    """Parses one ListObjectsV2 XML page, updates summaries, and returns NextContinuationToken."""
    root = ET.fromstring(xml_bytes)
    is_truncated = False
    next_token = ""

    for child in root:
        tag = _strip_xml_namespace(child.tag)
        if tag == "IsTruncated":
            is_truncated = (child.text or "").strip().lower() == "true"
            continue
        if tag == "NextContinuationToken":
            next_token = (child.text or "").strip()
            continue
        if tag != "Contents":
            continue

        key = ""
        size = 0
        last_modified = ""
        for field in child:
            field_tag = _strip_xml_namespace(field.tag)
            if field_tag == "Key":
                key = field.text or ""
            elif field_tag == "Size":
                size = int(field.text or "0")
            elif field_tag == "LastModified":
                last_modified = field.text or ""

        if normalized_prefix and not key.startswith(normalized_prefix):
            continue

        relative_key = key[len(normalized_prefix):]
        if not relative_key:
            continue

        backup_name = relative_key.split("/", 1)[0]
        if not backup_name:
            continue

        summary = summaries.get(backup_name)
        if summary is None:
            summary = BackupSummary(name=backup_name)
            summaries[backup_name] = summary

        summary.file_count += 1
        summary.total_bytes += size
        if last_modified > summary.last_modified:
            summary.last_modified = last_modified

    return next_token if is_truncated else ""


def list_backups(
    endpoint: str,
    bucket: str,
    prefix: str,
    region: str,
    access_key: str,
    secret_key: str,
    url_style: UrlStyle,
) -> Dict[str, BackupSummary]:
    """Fetches all objects under the backup prefix and groups them by backup name."""
    clean_prefix = prefix.strip("/")
    normalized_prefix = f"{clean_prefix}/" if clean_prefix else ""

    summaries: Dict[str, BackupSummary] = {}
    continuation_token = ""

    while True:
        query_params = {"list-type": "2"}
        if normalized_prefix:
            query_params["prefix"] = normalized_prefix
        if continuation_token:
            query_params["continuation-token"] = continuation_token

        status, body = send_s3_request(
            method="GET",
            endpoint=endpoint,
            bucket=bucket,
            object_key="",
            query_params=query_params,
            region=region,
            access_key=access_key,
            secret_key=secret_key,
            url_style=url_style,
        )
        if status == 404:
            raise RuntimeError(f"S3 bucket '{bucket}' does not exist at {endpoint}.")
        if status != 200:
            body_text = body.decode("utf-8", errors="replace").strip()
            raise RuntimeError(f"ListObjectsV2 failed (HTTP {status}): {body_text}")

        continuation_token = _parse_list_page(body, normalized_prefix, summaries)
        if not continuation_token:
            break

    return summaries


def print_table(summaries: Dict[str, BackupSummary]) -> None:
    """Prints a formatted table of backups ordered newest-first by LastModified."""
    if not summaries:
        print("No backups found.")
        return

    rows = sorted(
        summaries.values(),
        key=lambda item: (item.last_modified, item.name),
        reverse=True,
    )
    name_width = max(len("NAME"), max(len(row.name) for row in rows))
    print(f"{'NAME':<{name_width}}  {'FILES':>6}  {'SIZE':>10}  LAST_MODIFIED")
    for row in rows:
        size_str = _format_bytes(row.total_bytes)
        print(f"{row.name:<{name_width}}  {row.file_count:>6}  {size_str:>10}  {row.last_modified}")


def main() -> int:
    """CLI entry point for listing ClickHouse backups in S3."""
    parser = argparse.ArgumentParser(description="List ClickHouse backups in S3.")
    parser.add_argument("--endpoint", required=True)
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--prefix", default="")
    parser.add_argument("--region", default="us-east-1")
    parser.add_argument("--url-style", default=UrlStyle.PATH.value, choices=[s.value for s in UrlStyle])
    args = parser.parse_args()

    access_key = os.environ.get("S3_EFFECTIVE_ACCESS_KEY", "")
    secret_key = os.environ.get("S3_EFFECTIVE_SECRET_KEY", "")
    if not access_key or not secret_key:
        print("Error: S3_EFFECTIVE_ACCESS_KEY and S3_EFFECTIVE_SECRET_KEY are required.", file=sys.stderr)
        return 1

    try:
        summaries = list_backups(
            endpoint=args.endpoint,
            bucket=args.bucket,
            prefix=args.prefix,
            region=args.region,
            access_key=access_key,
            secret_key=secret_key,
            url_style=UrlStyle(args.url_style),
        )
        print_table(summaries)
        return 0
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
