#!/usr/bin/env bash
# Prints, second by second, what the phone shows around the app lock.
P=com.stockpilot.app; UI=stockpilot/mobile/scripts/ui.py
now() { date +%T; }
look() { adb shell rm -f /sdcard/ui.xml; local r; r=$(adb shell uiautomator dump /sdcard/ui.xml 2>&1 | tr '\n' ' '); rm -f ui.xml; adb pull /sdcard/ui.xml ui.xml >/dev/null 2>&1
  echo "[$(now)] $1 | dump: $r| focus: $(adb shell dumpsys window | grep -m1 mCurrentFocus | tr -d '\r')"; [ -f ui.xml ] && python3 $UI texts ui.xml | head -14 | tr '\n' '|'; echo; }
tapon() { look "before tap $1" >/dev/null; local p; p=$(python3 $UI center ui.xml "$1") && adb shell input tap $p || echo "NO $1"; sleep "${2:-3}"; }
pic() { adb exec-out screencap -p > s.png; python3 - "$1" <<'P' || true
import sys,base64,io
from PIL import Image
i=Image.open('s.png').convert('RGB'); i.thumbnail((360,800)); b=io.BytesIO(); i.save(b,'JPEG',quality=60); s=base64.b64encode(b.getvalue()).decode()
for k in range(0,len(s),4000): print(f'PIC {sys.argv[1]} {s[k:k+4000]}')
P
}
pin() { adb shell input text 1234; adb shell input keyevent KEYCODE_ENTER; }
pip install -q pillow
adb install -r StockPilot-test.apk; adb shell am start -n $P/.MainActivity; sleep 15
tapon "Just look around with a demo store" 12
for i in 1 2 3 4 5 6; do look r >/dev/null; python3 $UI center ui.xml "Got it" >/dev/null && break; tapon Next 2; done
tapon "Got it" 5
W=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1 | cut -dx -f1); H=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1 | cut -dx -f2)
top() { look "$1"; if python3 $UI center ui.xml "Profit after fees" >/dev/null; then echo "RESULT $1: Home starts at the top"; else echo "RESULT $1: top of Home not visible"; fi; pic "$2"; }
fresh() { adb shell am force-stop $P; sleep 1; adb shell am start -n $P/.MainActivity >/dev/null; sleep "$1"; }
echo "##### no lock"
adb shell input tap 160 300; sleep 1; adb shell input keyevent KEYCODE_BACK; fresh 8; top "no lock, finger" a
adb shell input keyevent KEYCODE_TAB; fresh 8; top "no lock, hardware key just before" b
adb shell input tap 160 20; adb shell settings put secure show_ime_with_hard_keyboard 1
fresh 8; tapon Settings 3; for i in 1 2; do adb shell input swipe 160 450 160 200 300; sleep 1; done
tapon "Privacy and lock" 3; adb shell locksettings set-pin 1234; sleep 2; tapon "App lock" 5; pin; sleep 4; look "lock on"
for round in 1 2; do
  echo "##### locked, confirmed on the on-screen keyboard, $round"; fresh 8
  adb shell dumpsys window InputMethod | grep -E "mFrame|frame=|touchable|isVisible" | head -5
  adb shell input text 1234; sleep 1
  for y in 95 92 89 86 97; do adb shell input tap $((W * 92 / 100)) $((H * y / 100)); sleep 2; adb shell dumpsys window | grep -m1 mCurrentFocus | grep -q MainActivity && { echo "RESULT submitted by a tap at $y%"; break; }; done
  sleep 2; top "locked, finger $round" "c$round"
done
fresh 8; pin; sleep 4; top "locked, hardware keyboard" d
