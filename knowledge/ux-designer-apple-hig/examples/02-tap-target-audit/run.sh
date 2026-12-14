#!/usr/bin/env bash
cd "$(dirname "$0")" && NODE_PATH=$(npm root -g) node audit.mjs 2>&1
