#!/usr/bin/env bash
# What Google Play would turn down, checked on the built APK: target Android version, permissions,
# cloud backup (the privacy policy says there is none), debug mode, and 16 KB memory pages.
set -euo pipefail
APK="$1"
tools=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
bad=0
say() { if [ "$1" = ok ]; then echo "ok   $2"; else echo "FAIL $2"; bad=1; fi; }
manifest=$("$tools/aapt2" dump xmltree "$APK" --file AndroidManifest.xml)
badging=$("$tools/aapt2" dump badging "$APK")

target=$(grep -oE "targetSdkVersion:'[0-9]+'" <<< "$badging" | grep -oE '[0-9]+')
say "$([ "$target" -ge 36 ] && echo ok || echo no)" "targets Android API $target (36 or newer)"

allowed=" INTERNET ACCESS_NETWORK_STATE POST_NOTIFICATIONS RECEIVE_BOOT_COMPLETED WAKE_LOCK USE_BIOMETRIC USE_FINGERPRINT BILLING DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION "
extra=$(grep -oE "uses-permission: name='[^']+'" <<< "$badging" | cut -d"'" -f2 | sort -u | while read -r p; do [[ "$allowed" == *" ${p##*.} "* ]] || echo "$p"; done)
say "$([ -z "$extra" ] && echo ok || echo no)" "only the permissions the app uses${extra:+, but also: $(tr '\n' ' ' <<< "$extra")}"

backup=$(grep -E 'android:allowBackup' <<< "$manifest" || true)
say "$(grep -qE '=(false|\(type 0x12\)0x0)' <<< "$backup" && echo ok || echo no)" "no cloud backup of store data"
say "$(grep -q 'application-debuggable' <<< "$badging" && echo no || echo ok)" "not debuggable"

say "$("$tools/zipalign" -c -P 16 4 "$APK" > /dev/null && echo ok || echo no)" "libraries are aligned to 16 KB in the package"
dir=$(mktemp -d)
unzip -qo "$APK" 'lib/arm64-v8a/*' 'lib/x86_64/*' -d "$dir"
small=$(find "$dir" -name '*.so' | while read -r so; do
  readelf -lW "$so" | awk '$1 == "LOAD" { print $NF }' | while read -r a; do [ $((a)) -ge 16384 ] || { echo "${so#"$dir"/}"; break; }; done
done)
rm -rf "$dir"
say "$([ -z "$small" ] && echo ok || echo no)" "libraries work with 16 KB memory pages${small:+, except: $(tr '\n' ' ' <<< "$small")}"
exit $bad
