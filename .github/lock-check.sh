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
tapon "Got it" 5; tapon Settings 3; for i in 1 2; do adb shell input swipe 160 450 160 200 300; sleep 1; done
look settings; tapon "Privacy and lock" 3; tapon "App lock" 3; look "no pin yet"
adb shell locksettings set-pin 1234; sleep 2; tapon "App lock" 4; look "prompt"; pic prompt; pin; sleep 4; look "after pin"; pic lockon
adb logcat -c
for round in 1 2; do
  echo "##### cold start $round"; adb shell am force-stop $P; sleep 2; adb shell am start -n $P/.MainActivity
  for i in 1 2 3 4; do look "cold $i"; done; pic "cold$round"; pin
  for i in 1 2 3 4 5 6 7 8; do look "typed $i"; sleep 1; done; pic "typed$round"
done
echo "##### coming back after a minute away"; adb shell input keyevent KEYCODE_HOME; sleep 65; adb shell am start -n $P/.MainActivity; sleep 3
look "back"; pic back; pin; for i in 1 2 3; do look "back typed $i"; done
echo "##### cancel, then Unlock"; adb shell am force-stop $P; sleep 1; adb shell am start -n $P/.MainActivity; sleep 7; look "prompt again"; adb shell input keyevent KEYCODE_BACK; sleep 1; adb shell input keyevent KEYCODE_BACK; sleep 2; look "cancelled"; pic cancelled
tapon Unlock 3; look "unlock tapped"; pin; sleep 3; look "in"
adb logcat -d -s ReactNativeJS:V AndroidRuntime:E BiometricService:V | tail -30
