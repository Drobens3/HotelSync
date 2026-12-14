#!/usr/bin/env bash
cd "$(dirname "$0")"
echo "## HotelSync manifest"; python3 validate_manifest.py manifest.webmanifest; echo "exit=$?"
echo "## negative: missing 512 icon, display=browser"
tmp=$(mktemp); trap 'rm -f $tmp' EXIT
python3 -c "import json;m=json.load(open('manifest.webmanifest'));m['icons']=m['icons'][:1];m['display']='browser';json.dump(m,open('$tmp','w'))"
python3 validate_manifest.py $tmp | grep -E "FAIL|passed"; echo "exit=${PIPESTATUS[0]}"
