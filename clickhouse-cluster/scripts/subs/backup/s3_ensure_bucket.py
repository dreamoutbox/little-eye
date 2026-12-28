#!/usr/bin/env python3
"""Ensures an S3 bucket exists, creating it if missing (HTTP 404).

Reads credentials from S3_EFFECTIVE_ACCESS_KEY and S3_EFFECTIVE_SECRET_KEY so secrets
are never exposed in process arguments.

Usage:
    S3_EFFECTIVE_ACCESS_KEY=rustfsadmin S3_EFFECTIVE_SECRET_KEY=rustfsadmin \\
      python3 ./scripts/subs/backup/s3_ensure_bucket.py \\
      --endpoint http://127.0.0.1:9100 --bucket clickhouse-backups --region us-east-1
"""

import argparse
import os
import sys

from s3_sigv4_request import send_s3_request
from s3_url_style import UrlStyle


def ensure_bucket(
    endpoint: str,
    bucket: str,
    region: str,
    access_key: str,
    secret_key: str,
    url_style: UrlStyle,
) -> str:
    """Checks whether the bucket exists and creates it when absent.

    Args:
        endpoint: Base S3 endpoint URL.
        bucket: Target bucket name.
        region: S3 region name.
        access_key: S3 access key ID.
        secret_key: S3 secret access key.
        url_style: Path-style or virtual-hosted addressing.

    Returns:
        Status string: "exists" or "created".
    """
    head_status, head_body = send_s3_request(
        method="HEAD",
        endpoint=endpoint,
        bucket=bucket,
        object_key="",
        query_params={},
        region=region,
        access_key=access_key,
        secret_key=secret_key,
        url_style=url_style,
    )
    if head_status == 200:
        return "exists"

    if head_status != 404:
        body_text = head_body.decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"HEAD bucket '{bucket}' failed (HTTP {head_status}): {body_text}")

    # S3 requires LocationConstraint in the PUT body for regions other than us-east-1.
    create_payload = b""
    if region and region != "us-east-1":
        xml_body = (
            '<CreateBucketConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">'
            f"<LocationConstraint>{region}</LocationConstraint>"
            "</CreateBucketConfiguration>"
        )
        create_payload = xml_body.encode("utf-8")

    put_status, put_body = send_s3_request(
        method="PUT",
        endpoint=endpoint,
        bucket=bucket,
        object_key="",
        query_params={},
        region=region,
        access_key=access_key,
        secret_key=secret_key,
        url_style=url_style,
        payload=create_payload,
    )
    if put_status in (200, 204, 409):
        return "created" if put_status in (200, 204) else "exists"

    body_text = put_body.decode("utf-8", errors="replace").strip()
    raise RuntimeError(f"PUT bucket '{bucket}' failed (HTTP {put_status}): {body_text}")


def main() -> int:
    """CLI entry point for ensuring an S3 bucket exists."""
    parser = argparse.ArgumentParser(description="Ensure an S3 bucket exists.")
    parser.add_argument("--endpoint", required=True)
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--region", default="us-east-1")
    parser.add_argument("--url-style", default=UrlStyle.PATH.value, choices=[s.value for s in UrlStyle])
    args = parser.parse_args()

    access_key = os.environ.get("S3_EFFECTIVE_ACCESS_KEY", "")
    secret_key = os.environ.get("S3_EFFECTIVE_SECRET_KEY", "")
    if not access_key or not secret_key:
        print("Error: S3_EFFECTIVE_ACCESS_KEY and S3_EFFECTIVE_SECRET_KEY are required.", file=sys.stderr)
        return 1

    try:
        result = ensure_bucket(
            endpoint=args.endpoint,
            bucket=args.bucket,
            region=args.region,
            access_key=access_key,
            secret_key=secret_key,
            url_style=UrlStyle(args.url_style),
        )
        print(result)
        return 0
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
