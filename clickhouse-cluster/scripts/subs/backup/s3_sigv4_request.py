#!/usr/bin/env python3
"""Signs and sends S3 HTTP requests using AWS Signature Version 4 (stdlib only).

Used internally by s3_ensure_bucket.py and s3_list_backups.py.

Example:
    from s3_sigv4_request import send_s3_request
    from s3_url_style import UrlStyle
    status, body = send_s3_request(
        method="HEAD",
        endpoint="http://127.0.0.1:9100",
        bucket="clickhouse-backups",
        object_key="",
        query_params={},
        region="us-east-1",
        access_key="rustfsadmin",
        secret_key="rustfsadmin",
        url_style=UrlStyle.PATH,
    )
"""

from datetime import datetime, timezone
import hashlib
import hmac
from typing import Dict, Tuple
from urllib import error, parse, request

from s3_url_style import UrlStyle


def _hmac_sha256(key: bytes, message: str) -> bytes:
    """Computes an HMAC-SHA256 digest for AWS SigV4 key derivation."""
    return hmac.new(key, message.encode("utf-8"), hashlib.sha256).digest()


def _format_host_header(parsed: parse.ParseResult, host_name: str) -> str:
    """Formats the HTTP Host header, omitting default ports for http/https."""
    port = parsed.port
    is_default_http = parsed.scheme == "http" and port == 80
    is_default_https = parsed.scheme == "https" and port == 443
    if port is None or is_default_http or is_default_https:
        return host_name
    return f"{host_name}:{port}"


def _build_target_parts(
    endpoint: str,
    bucket: str,
    object_key: str,
    url_style: UrlStyle,
) -> Tuple[str, str, str]:
    """Resolves scheme, Host header, and canonical URI path for path or virtual-hosted style."""
    parsed = parse.urlparse(endpoint.rstrip("/"))
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError(f"Invalid S3 endpoint URL: {endpoint}")

    clean_key = object_key.lstrip("/")
    if url_style == UrlStyle.VIRTUAL:
        host_name = f"{bucket}.{parsed.hostname}"
        raw_path = f"/{clean_key}" if clean_key else "/"
    else:
        host_name = parsed.hostname
        raw_path = f"/{bucket}/{clean_key}" if clean_key else f"/{bucket}"

    host_header = _format_host_header(parsed, host_name)
    canonical_uri = parse.quote(raw_path, safe="/-_.~")
    return parsed.scheme, host_header, canonical_uri


def _build_canonical_query(query_params: Dict[str, str]) -> str:
    """Encodes and sorts query parameters per AWS SigV4 specification."""
    encoded_pairs = []
    for key, value in query_params.items():
        encoded_key = parse.quote(str(key), safe="-_.~")
        encoded_val = parse.quote(str(value), safe="-_.~")
        encoded_pairs.append((encoded_key, encoded_val))

    encoded_pairs.sort()
    return "&".join(f"{key}={val}" for key, val in encoded_pairs)


def send_s3_request(
    method: str,
    endpoint: str,
    bucket: str,
    object_key: str,
    query_params: Dict[str, str],
    region: str,
    access_key: str,
    secret_key: str,
    url_style: UrlStyle = UrlStyle.PATH,
    payload: bytes = b"",
    timeout_seconds: int = 30,
) -> Tuple[int, bytes]:
    """Sends a SigV4-signed HTTP request to an S3-compatible endpoint.

    Args:
        method: HTTP verb (e.g., "GET", "HEAD", "PUT").
        endpoint: Base S3 endpoint URL (e.g., "http://127.0.0.1:9100").
        bucket: Target S3 bucket name.
        object_key: Object key within the bucket (empty string for bucket-level calls).
        query_params: Query string parameters to include and sign.
        region: AWS/S3 signing region (e.g., "us-east-1").
        access_key: S3 access key ID.
        secret_key: S3 secret access key.
        url_style: Path-style or virtual-hosted addressing.
        payload: Raw request body bytes.
        timeout_seconds: HTTP socket timeout in seconds.

    Returns:
        Tuple of (http_status_code, response_body_bytes).
    """
    scheme, host_header, canonical_uri = _build_target_parts(
        endpoint=endpoint,
        bucket=bucket,
        object_key=object_key,
        url_style=url_style,
    )
    canonical_query = _build_canonical_query(query_params)

    now = datetime.now(timezone.utc)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    payload_hash = hashlib.sha256(payload).hexdigest()

    canonical_headers = (
        f"host:{host_header}\n"
        f"x-amz-content-sha256:{payload_hash}\n"
        f"x-amz-date:{amz_date}\n"
    )
    signed_headers = "host;x-amz-content-sha256;x-amz-date"

    canonical_request = "\n".join([
        method,
        canonical_uri,
        canonical_query,
        canonical_headers,
        signed_headers,
        payload_hash,
    ])

    credential_scope = f"{date_stamp}/{region}/s3/aws4_request"
    request_hash = hashlib.sha256(canonical_request.encode("utf-8")).hexdigest()
    string_to_sign = "\n".join([
        "AWS4-HMAC-SHA256",
        amz_date,
        credential_scope,
        request_hash,
    ])

    date_key = _hmac_sha256(f"AWS4{secret_key}".encode("utf-8"), date_stamp)
    region_key = _hmac_sha256(date_key, region)
    service_key = _hmac_sha256(region_key, "s3")
    signing_key = _hmac_sha256(service_key, "aws4_request")
    signature = hmac.new(signing_key, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

    authorization = (
        f"AWS4-HMAC-SHA256 Credential={access_key}/{credential_scope}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )

    request_url = f"{scheme}://{host_header}{canonical_uri}"
    if canonical_query:
        request_url = f"{request_url}?{canonical_query}"

    headers = {
        "Host": host_header,
        "x-amz-date": amz_date,
        "x-amz-content-sha256": payload_hash,
        "Authorization": authorization,
    }

    req_data = payload if method in ("PUT", "POST") else None
    http_request = request.Request(request_url, data=req_data, headers=headers, method=method)

    try:
        with request.urlopen(http_request, timeout=timeout_seconds) as response:
            return response.status, response.read()
    except error.HTTPError as http_err:
        return http_err.code, http_err.read()
