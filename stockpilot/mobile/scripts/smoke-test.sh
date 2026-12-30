#!/usr/bin/env bash
# Installs the APK on an emulator and taps through on-phone mode, the way a new user would.
# Prints what's on screen at each step and fails on a crash or a missing screen.
set -uo pipefail
APK="$1"
OUT="${2:-smoke}"
PKG=com.stockpilot.app
HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT"
step=0
fail() { echo "SMOKE FAIL: $*"; adb logcat -d -s ReactNativeJS:V AndroidRuntime:E > "$OUT/logcat.txt"; tail -80 "$OUT/logcat.txt"; exit 1; }
dump() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml "$OUT/ui.xml" >/dev/null 2>&1; }
shot() { step=$((step + 1)); adb exec-out screencap -p > "$OUT/$(printf %02d $step)-$1.png"; }
alive() { adb shell pidof "$PKG" >/dev/null || fail "app is not running (crashed?)"; }
expect() { # wait up to $2 seconds for text $1 to be on screen; if it still isn't, scroll to look for it
  for _ in $(seq 1 "${2:-30}"); do dump; python3 "$HERE/ui.py" center "$OUT/ui.xml" "$1" >/dev/null && return 0; sleep 1; done
  locate_el "$1" >/dev/null && return 0
  echo "--- screen ---"; python3 "$HERE/ui.py" texts "$OUT/ui.xml" | head -60; fail "did not see \"$1\""
}
read -r W H < <(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1 | tr x ' ')
swipe_up() { adb shell input swipe $((W / 2)) $((H * 7 / 10)) $((W / 2)) $((H * 3 / 10)) 300; sleep 1; }
swipe_down() { adb shell input swipe $((W / 2)) $((H * 3 / 10)) $((W / 2)) $((H * 7 / 10)) 300; sleep 1; }
to_top() { # scroll up until $1 is on screen
  for _ in 1 2 3 4 5 6 7 8 9 10; do dump; python3 "$HERE/ui.py" center "$OUT/ui.xml" "$1" >/dev/null && return 0; swipe_down; done
}
locate_el() { # look for $1 on screen, scrolling down, then back up; prints "x y"
  for dir in down up; do # going up covers the way down plus whatever was already scrolled past
    for _ in $(seq 1 "$([ "$dir" = down ] && echo 8 || echo 18)"); do
      dump
      python3 "$HERE/ui.py" center "$OUT/ui.xml" "$1" && return 0
      if [ "$dir" = down ]; then swipe_up; else swipe_down; fi
    done
  done
  return 1
}
tap() { # tap the element labelled $1, scrolling to find it if needed
  local pos
  pos=$(locate_el "$1") || { echo "--- screen ---"; python3 "$HERE/ui.py" texts "$OUT/ui.xml" | head -60; fail "nothing to tap called \"$1\""; }
  adb shell input tap $pos; sleep "${2:-2}"
}
seek() { # wait for $1 to load, then scroll to find it
  sleep "${2:-2}"
  locate_el "$1" >/dev/null || { echo "--- screen ---"; python3 "$HERE/ui.py" texts "$OUT/ui.xml" | head -60; fail "did not find \"$1\""; }
}

screen() { dump; echo "=== $1 ==="; python3 "$HERE/ui.py" texts "$OUT/ui.xml" | head -40; }
hide_keyboard() { adb shell dumpsys input_method | grep -q "mInputShown=true" && adb shell input keyevent KEYCODE_BACK; sleep 1; }
type_into() { # tap the field labelled or hinted $1 and type $2
  tap "$1" 1; adb shell input text "$(printf %s "$2" | sed 's/ /%s/g')"; sleep 1; hide_keyboard
}

close_reveal() { # the first real numbers open the reveal: close it
  for _ in $(seq 1 15); do
    dump
    python3 "$HERE/ui.py" center "$OUT/ui.xml" "See my dashboard" >/dev/null && return 0
    if python3 "$HERE/ui.py" center "$OUT/ui.xml" "Close" >/dev/null; then shot "$1"; screen "Reveal after import"; tap "Close" 3; return 0; fi
    sleep 1
  done
}

adb install -r "$APK" || fail "install failed"
adb logcat -c
adb shell am start -n "$PKG/.MainActivity" || fail "could not start"
# No server in this build: the app opens straight into on-phone mode, no sign-in.
expect "Just look around with a demo store" 90; alive; shot first-open; screen "First open"
tap "Just look around with a demo store" 6
# The reveal: one finding at a time, then Home.
expect "What you really kept" 90; alive; shot reveal; screen "Reveal"
for _ in 1 2 3 4 5 6; do dump; if python3 "$HERE/ui.py" center "$OUT/ui.xml" "Got it" >/dev/null; then break; fi; tap "Next" 2; done
shot reveal-last; screen "Reveal, last finding"; tap "Got it" 3
expect "Profit after fees" 90; alive; seek "This week’s plan"; shot home; screen "Home with demo store"
# Smart alerts on Home, and the one-time offer of phone notifications (Android asks for permission).
to_top "Needs your attention"
seek "Want a nudge when something needs you?" 2; tap "Turn on" 3
dump; if python3 "$HERE/ui.py" center "$OUT/ui.xml" "Allow" >/dev/null; then tap "Allow" 2; fi
shot notifications-on
tap "Forecast" 6; expect "Next week" 60; alive; shot forecast; screen "Forecast"
tap "Trends" 4; expect "Trending now" 30; shot trends; screen "Trends"
tap "Add to my store" 3
tap "Tools" 3; expect "Ask StockPilot" 30; seek "Supplier orders"; shot tools
tap "Profit leak finder" 4; expect "Slipping away a month" 60; alive; shot leaks; screen "Profit leaks"
adb shell input keyevent KEYCODE_BACK; sleep 2
tap "Smart alerts" 4; expect "Phone notifications" 60; seek "Turn off notifications"; alive; shot alerts; screen "Alerts"
adb shell input keyevent KEYCODE_BACK; sleep 2
tap "Supplier orders" 6; expect "Total at cost price" 60; alive; shot orders; screen "Supplier orders"
# Mark it as ordered: it moves to "On the way", and arriving adds it to the stock.
tap "I’ve ordered this" 3; to_top "On the way"; seek "It arrived"; shot on-the-way; screen "On the way"
tap "It arrived" 3; to_top "Added to your stock"; alive
adb shell input keyevent KEYCODE_BACK; sleep 2
tap "Weekly Plan" 6; expect "Weekly Plan" 60; seek "Do this week"; shot weekly-plan; screen "Weekly plan"
seek "Share this plan"
adb shell input keyevent KEYCODE_BACK; sleep 2
# Product Check without AI: the numbers from the user's own test (cost 300, price 350 on eBay).
tap "Money report" 4; expect "What’s left" 60; tap "Add ads, shipping, other costs" 2; type_into "250" "120"; tap "Save" 3; seek '-$120'; alive; shot money; screen "Money report"
adb shell input keyevent KEYCODE_BACK; sleep 2
tap "Product Check" 4; expect "Product idea" 20
type_into "e.g. heated pet bed with timer" "Phone mount for rideshare drivers"
type_into "24.99" "350"; type_into "6.50" "300"
tap "Should I sell this?" 3; seek "Skip it at this price"; shot product-check; screen "Product check"
seek "Is it trending?"; seek "Cheap test plan"
adb shell input keyevent KEYCODE_BACK; sleep 2
# Ask StockPilot: the on-phone brain answers from the store's own numbers, and explains how.
tap "Ask StockPilot" 4; tap "What should I reorder?" 4; seek "How I worked this out" 3; shot ask; screen "Ask"
type_into "Ask about your store…" "why did sales drop this week"; tap "Send" 4; seek "the same days last week" 3
# The follow-up keeps the question ("why…") and moves it to last month, compared with the month before.
before_last=$(date -u -d "$(date -u +%Y-%m-01) -2 month" +%B)
type_into "Ask about your store…" "and last month"; tap "Send" 4; seek "in $before_last" 3; shot ask-follow-up; screen "Ask follow-up"
adb shell input keyevent KEYCODE_BACK; sleep 2
# Listing Writer without AI.
tap "Listing Writer" 4; type_into "e.g. Self-cleaning slicker brush" "No-pull dog harness"
tap "Write listing" 3; seek "Bullet points"; shot listing; screen "Listing"
adb shell input keyevent KEYCODE_BACK; sleep 2
tap "Home" 3; to_top "Settings"; tap "Settings" 3; expect "Your store" 20; alive; shot settings; screen "Settings"
# Dark mode, picked in the app: it must stay after a restart.
tap "Appearance" 3; tap "Theme: Dark" 2; alive; shot dark-appearance; screen "Appearance"; tap "Text size: Large" 2; shot large-text; tap "Text size: Normal" 1
adb shell input keyevent KEYCODE_BACK; sleep 2
tap "Notifications" 3; seek "Weekly digest"; seek "Send me a test"; tap "Send me a test" 4; shot notifications; screen "Notification settings"
adb shell input keyevent KEYCODE_BACK; sleep 2
# The emulator has no fingerprint or PIN yet: the lock must say so. Then with a PIN it locks and opens.
tap "Privacy and lock" 3; tap "App lock" 3; seek "Set up a fingerprint, face or PIN"; alive
adb shell locksettings set-pin 1234 >/dev/null 2>&1; sleep 2
tap "App lock" 4; shot lock-prompt; adb shell input text 1234; adb shell input keyevent KEYCODE_ENTER; sleep 4
expect "Lock again after" 20; shot lock-on; screen "Lock on"
adb shell am force-stop "$PKG"; sleep 2; adb shell am start -n "$PKG/.MainActivity"; sleep 8; shot locked
dump; if python3 "$HERE/ui.py" center "$OUT/ui.xml" "Profit after fees" >/dev/null; then fail "the store is visible while locked"; fi
adb shell input keyevent KEYCODE_BACK; sleep 1; adb shell input keyevent KEYCODE_BACK; sleep 2
expect "StockPilot is locked" 20; shot lock-screen; tap "Unlock" 3 # cancelling the prompt keeps it locked
adb shell input text 1234; adb shell input keyevent KEYCODE_ENTER; sleep 4
# A typed key puts Android in keyboard mode, which scrolls Home to the first control: go back up.
to_top "Profit after fees"; expect "Profit after fees" 10; alive; shot unlocked; screen "Unlocked, still dark"
tap "Settings" 3; tap "Privacy and lock" 3; tap "App lock" 4; adb shell input text 1234; adb shell input keyevent KEYCODE_ENTER; sleep 4
adb shell locksettings clear --old 1234 >/dev/null 2>&1; sleep 1
tap "Hide amounts" 2; adb shell input keyevent KEYCODE_BACK; sleep 2; adb shell input keyevent KEYCODE_BACK; sleep 2
to_top "Show amounts"; shot hidden-amounts; screen "Hidden amounts"; tap "Show amounts" 2
to_top "Settings"; tap "Settings" 3; tap "Goal, tax and monthly costs" 3; sleep 1
# Android may report the empty field by its hint or by its label.
dump; if python3 "$HERE/ui.py" center "$OUT/ui.xml" "e.g. 3000" >/dev/null; then type_into "e.g. 3000" "3000"; else type_into "Monthly profit goal" "3000"; fi
tap "Save" 3; shot goal; screen "Goal, tax and costs"; adb shell input keyevent KEYCODE_BACK; sleep 2
tap "Stock and reordering" 5; seek "to order"; tap "An order lasts: 4 weeks" 4; alive; shot stock-rules; screen "Stock rules"; tap "An order lasts: 2 weeks" 3; adb shell input keyevent KEYCODE_BACK; sleep 2
tap "Appearance" 3; tap "Theme: Same as phone" 2; adb shell input keyevent KEYCODE_BACK; sleep 2
tap "Import sales or stock" 3; expect "Bring in your sales" 20; shot import; screen "Import"
tap "Amazon" 3; tap "No file yet? Try a sample" 10; seek "Looks right: import" 5; shot import-preview; screen "Import preview"
tap "Looks right: import" 6; close_reveal amazon-reveal; seek "See my dashboard" 3; alive; shot import-done; screen "Import done"
# Pick a real file through Android's file picker (best effort: the picker's layout differs by Android version).
day() { date -u -d "$1 days ago" +%Y-%m-%d; }
printf 'Date,Product,Qty,Price\n%s,Phone test mug,2,9.99\n%s,Phone test mug,1,9.99\n' "$(day 4)" "$(day 3)" > "$OUT/phone-test.csv"
adb push "$OUT/phone-test.csv" /sdcard/Download/phone-test.csv >/dev/null
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/phone-test.csv >/dev/null 2>&1
tap "Upload another file" 3; tap "Choose a file" 5; shot picker
picked=no
for target in "phone-test.csv" "Show roots" "Downloads" "phone-test.csv"; do
  dump
  if python3 "$HERE/ui.py" center "$OUT/ui.xml" "$target" >/dev/null; then tap "$target" 3; [ "$target" = phone-test.csv ] && picked=yes && break; fi
done
if [ "$picked" = yes ]; then
  seek "Looks right: import" 5; screen "Own file preview"; seek "This replaces the demo store" 1; tap "Looks right: import" 6; close_reveal own-reveal; seek "See my dashboard" 3; shot own-file-done; screen "Own file imported"
else
  echo "NOTE: could not drive the system file picker on this emulator; skipped the own-file step."; screen "Picker"; adb shell input keyevent KEYCODE_BACK; sleep 2
fi
alive
# Reopen the app: on-phone data must still be there.
adb shell am force-stop "$PKG"; sleep 2; adb shell am start -n "$PKG/.MainActivity"
expect "Profit after fees" 90; [ "$picked" = yes ] && seek "Phone test mug"; shot reopened; screen "After reopening"
# Opening a file from another app ("Open with"), and sharing one to StockPilot: both land on the check screen.
printf 'Date,Product,Qty,Price\n%s,Emailed lamp,3,24.50\n' "$(day 2)" > "$OUT/emailed.csv"
adb push "$OUT/emailed.csv" /sdcard/Download/emailed.csv >/dev/null
adb shell content call --uri content://media --method scan_file --arg /sdcard/Download/emailed.csv >/dev/null 2>&1
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/emailed.csv >/dev/null 2>&1; sleep 2
file_id=$(adb shell "content query --uri content://media/external/file --projection _id:_display_name" | grep emailed.csv | grep -oE '_id=[0-9]+' | cut -d= -f2 | tail -1)
echo "emailed.csv is content://media/external/file/$file_id"
open_from_outside() { # $1 = name, the rest = the intent
  local name="$1"; shift
  adb shell am start "$@" --grant-read-uri-permission -n "$PKG/.MainActivity"; sleep 6; alive; shot "$name"; screen "$name"
  if locate_el "Looks right: import" >/dev/null; then echo "OUTSIDE FILE OK: $name"; else echo "OUTSIDE FILE NOT READ: $name"; fi
}
if [ -n "$file_id" ]; then
  uri="content://media/external/file/$file_id"
  open_from_outside share -a android.intent.action.SEND -t text/csv --eu android.intent.extra.STREAM "$uri"
  open_from_outside open-with -a android.intent.action.VIEW -d "$uri" -t text/csv
  if locate_el "Looks right: import" >/dev/null; then tap "Looks right: import" 6; close_reveal open-with-reveal; seek "See my dashboard" 3; tap "See my dashboard" 3; else adb shell input keyevent KEYCODE_BACK; sleep 2; fi
fi
adb shell am force-stop "$PKG"; sleep 2; adb shell am start -n "$PKG/.MainActivity"; expect "Profit after fees" 90
# Connections: the screens open, and a wrong address is explained instead of crashing.
to_top "Settings"; tap "Settings" 3; tap "Connected shops and sheets" 3; expect "WooCommerce" 20; shot connections
tap "Google Sheet or file link" 3; type_into "https://docs.google.com/" "https://raw.githubusercontent.com/hammertime97/nothing-here/main/no.csv"; tap "Read my sheet" 6; alive; shot link-wrong; screen "Wrong link"
adb shell input keyevent KEYCODE_BACK; sleep 2; tap "Shopify" 3; seek "Copy the access scopes"; tap "Copy the access scopes" 1; alive; shot connect-shopify; screen "Connect Shopify"
adb shell input keyevent KEYCODE_BACK; sleep 1; adb shell input keyevent KEYCODE_BACK; sleep 1; adb shell input keyevent KEYCODE_BACK; sleep 2
# Excel through the importer (SheetJS on the phone).
tap "Home" 3; to_top "Settings"; tap "Settings" 3; tap "Import sales or stock" 3; expect "Bring in your sales" 20
tap "My own spreadsheet" 3; tap "No file yet? Try a sample" 8; seek "Looks right: import" 5; screen "Excel preview"
tap "Looks right: import" 2; tap "Add them" 6; seek "See my dashboard" 3; alive; shot excel-done; screen "Excel imported"
tap "See my dashboard" 3; seek "Profit after fees" 5
# A big store: 554 products. Time each screen on the phone.
ms() { date +%s%3N; }
tap "Home" 3; to_top "Settings"; tap "Settings" 3; tap "Export, undo and delete" 3; tap "Load big demo store" 2; tap "Replace my data" 1
t0=$(ms); expect "Urban Nest" 120; seek "Profit after fees"; echo "TIMING big store loaded and Home shown: $(( $(ms) - t0 )) ms"; alive; shot big-home; screen "Big store home"
t0=$(ms); tap "Forecast" 1; expect "Expected revenue" 120; echo "TIMING Forecast tab (first time, 200 products on Free): $(( $(ms) - t0 )) ms"; seek "tracked yet"; shot big-forecast; screen "Big store forecast"; to_top "Next week"
tap "Tools" 3; t0=$(ms); tap "Supplier orders" 1; expect "Total at cost price" 120; echo "TIMING Supplier orders: $(( $(ms) - t0 )) ms"; shot big-orders; screen "Big store orders"
adb shell input keyevent KEYCODE_BACK; sleep 2
# Pro (test switch), then the Pro-only parts.
tap "Upgrade to Pro" 3; seek "Products with forecasts" 3; shot paywall; tap "Try Pro on this phone" 3
t0=$(ms); tap "Forecast" 1; expect "Expected revenue" 120; echo "TIMING Forecast tab on Pro (554 products): $(( $(ms) - t0 )) ms"; alive
tap "Export forecasts to spreadsheet" 4; shot export-share-sheet; screen "Share sheet"; alive; adb shell input keyevent KEYCODE_BACK; sleep 2
tap "Tools" 3; tap "Money report" 5; seek "Your money makers"; seek "Bought together"; shot pro-money; screen "Pro money report"; adb shell input keyevent KEYCODE_BACK; sleep 2
tap "Tools" 3; t0=$(ms); tap "Profit leak finder" 1; expect "Slipping away a month" 120; echo "TIMING Profit leaks (554 products): $(( $(ms) - t0 )) ms"
seek "Export leaks to spreadsheet"; shot pro-leaks; adb shell input keyevent KEYCODE_BACK; sleep 2
# Reopen with the big store: remembered forecasts should make it quick.
adb shell am force-stop "$PKG"; sleep 2; t0=$(ms); adb shell am start -n "$PKG/.MainActivity"
expect "Urban Nest" 120; echo "TIMING reopen to Home (big store): $(( $(ms) - t0 )) ms"
t0=$(ms); tap "Forecast" 1; expect "Expected revenue" 120; echo "TIMING Forecast tab after reopening: $(( $(ms) - t0 )) ms"; alive
adb logcat -d -s ReactNativeJS:V AndroidRuntime:E > "$OUT/logcat.txt"
if grep -E "FATAL EXCEPTION|Unhandled (JS )?Exception|TypeError|ReferenceError" "$OUT/logcat.txt"; then fail "errors in the log"; fi
echo "SMOKE OK"
