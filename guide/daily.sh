#!/bin/sh
# Run once a day (cron). Set your tuner's IP address.
cd "$(dirname "$0")" || exit 1
HDHR_IP=YOUR-HDHOMERUN-IP python3 update_guide.py >> update.log 2>&1
