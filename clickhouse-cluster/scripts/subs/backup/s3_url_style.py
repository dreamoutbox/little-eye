#!/usr/bin/env python3
"""Defines the closed set of supported S3 URL addressing styles."""

from enum import Enum


class UrlStyle(str, Enum):
    """Addressing style for constructing S3 request URLs."""

    PATH = "path"
    VIRTUAL = "virtual"
