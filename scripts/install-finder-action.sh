#!/bin/zsh
# 🖱️ Finder에서 "주민에게 맡기기" — 파일을 고르고 오른쪽 클릭 → 빠른 동작 → 주민에게 맡기기
#
# 하는 일: 고른 파일을 전령의 받는곳 폴더로 "복사"한다 (원본은 그대로). 그러면 오 나의 헤르메스가
#         그 파일을 일감으로 정리해 🕊️ 전령에 올리고, 보호자가 승인하면 알맞은 주민이 맡는다.
# 설치:   scripts/install-finder-action.sh          (~/Library/Services 에 빠른 동작 하나를 만든다)
# 지우기: scripts/install-finder-action.sh --remove
# 이 스크립트는 보호자가 직접 실행한다 (맥의 서비스 메뉴에 항목을 더하므로).
set -e
NAME="주민에게 맡기기"
DEST="$HOME/Library/Services/$NAME.workflow"
INBOX="${OMH_VILLAGE_DIR:-$HOME/.hermes/ohmyhermes-village}/courier/받는곳"

if [[ "$1" == "--remove" ]]; then
  if [[ -d "$DEST" ]]; then
    mv "$DEST" "$HOME/.Trash/$NAME-$(date +%H%M%S).workflow"
    echo "빠른 동작을 휴지통으로 옮겼어요."
  else
    echo "설치된 빠른 동작이 없어요."
  fi
  exit 0
fi

mkdir -p "$DEST/Contents" "$INBOX"
# 빠른 동작이 돌리는 명령: 고른 것 가운데 파일만 받는곳으로 복사 (같은 이름이 있으면 덮어쓰지 않는다)
read -r -d '' COMMAND <<SH || true
INBOX="$INBOX"
mkdir -p "\$INBOX"
n=0
for f in "\$@"; do
  [ -f "\$f" ] || continue
  cp -n "\$f" "\$INBOX/" && n=\$((n+1))
done
if [ "\$n" -gt 0 ]; then
  osascript -e "display notification \"파일 \$n개를 전령의 받는곳에 넣었어요. 오 나의 헤르메스의 전령에서 승인해 주세요.\" with title \"🕊️ 주민에게 맡기기\""
else
  osascript -e "display notification \"맡길 파일이 없어요 (폴더는 맡길 수 없어요).\" with title \"🕊️ 주민에게 맡기기\""
fi
SH
ESCAPED=$(printf '%s' "$COMMAND" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g')

cat > "$DEST/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>NSServices</key>
  <array>
    <dict>
      <key>NSMenuItem</key>
      <dict><key>default</key><string>$NAME</string></dict>
      <key>NSMessage</key><string>runWorkflowAsService</string>
      <key>NSSendFileTypes</key>
      <array><string>public.item</string></array>
    </dict>
  </array>
</dict>
</plist>
PLIST

cat > "$DEST/Contents/document.wflow" <<WFLOW
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>AMApplicationBuild</key><string>523</string>
  <key>AMApplicationVersion</key><string>2.10</string>
  <key>AMDocumentVersion</key><string>2</string>
  <key>actions</key>
  <array>
    <dict>
      <key>action</key>
      <dict>
        <key>AMAccepts</key>
        <dict>
          <key>Container</key><string>List</string>
          <key>Optional</key><true/>
          <key>Types</key><array><string>com.apple.cocoa.string</string></array>
        </dict>
        <key>AMActionVersion</key><string>2.0.3</string>
        <key>AMApplication</key><array><string>Automator</string></array>
        <key>AMParameterProperties</key>
        <dict>
          <key>COMMAND_STRING</key><dict/>
          <key>CheckedForUserDefaultShell</key><dict/>
          <key>inputMethod</key><dict/>
          <key>shell</key><dict/>
          <key>source</key><dict/>
        </dict>
        <key>AMProvides</key>
        <dict>
          <key>Container</key><string>List</string>
          <key>Types</key><array><string>com.apple.cocoa.string</string></array>
        </dict>
        <key>ActionBundlePath</key><string>/System/Library/Automator/Run Shell Script.action</string>
        <key>ActionName</key><string>Run Shell Script</string>
        <key>ActionParameters</key>
        <dict>
          <key>COMMAND_STRING</key><string>$ESCAPED</string>
          <key>CheckedForUserDefaultShell</key><true/>
          <key>inputMethod</key><integer>1</integer>
          <key>shell</key><string>/bin/zsh</string>
          <key>source</key><string></string>
        </dict>
        <key>BundleIdentifier</key><string>com.apple.RunShellScript</string>
        <key>CFBundleVersion</key><string>2.0.3</string>
        <key>CanShowSelectedItemsWhenRun</key><false/>
        <key>CanShowWhenRun</key><true/>
        <key>Category</key><array><string>AMCategoryUtilities</string></array>
        <key>Class Name</key><string>RunShellScriptAction</string>
        <key>InputUUID</key><string>6C2C9F1E-2B55-4E0B-9D0B-0A5C6E1F7A01</string>
        <key>Keywords</key><array><string>Shell</string><string>Script</string></array>
        <key>OutputUUID</key><string>6C2C9F1E-2B55-4E0B-9D0B-0A5C6E1F7A02</string>
        <key>UUID</key><string>6C2C9F1E-2B55-4E0B-9D0B-0A5C6E1F7A03</string>
        <key>UnlocalizedApplications</key><array><string>Automator</string></array>
        <key>arguments</key><dict/>
        <key>isViewVisible</key><integer>1</integer>
      </dict>
    </dict>
  </array>
  <key>connectors</key><dict/>
  <key>workflowMetaData</key>
  <dict>
    <key>applicationBundleIDsByPath</key><dict/>
    <key>applicationPaths</key><array/>
    <key>inputTypeIdentifier</key><string>com.apple.Automator.fileSystemObject</string>
    <key>outputTypeIdentifier</key><string>com.apple.Automator.nothing</string>
    <key>presentationMode</key><integer>15</integer>
    <key>processesInput</key><false/>
    <key>serviceInputTypeIdentifier</key><string>com.apple.Automator.fileSystemObject</string>
    <key>serviceOutputTypeIdentifier</key><string>com.apple.Automator.nothing</string>
    <key>serviceProcessesInput</key><false/>
    <key>systemImageName</key><string>NSTouchBarSend</string>
    <key>useAutomaticInputType</key><false/>
    <key>workflowTypeIdentifier</key><string>com.apple.Automator.servicesMenu</string>
  </dict>
</dict>
</plist>
WFLOW

plutil -lint "$DEST/Contents/Info.plist" "$DEST/Contents/document.wflow" >/dev/null
/System/Library/CoreServices/pbs -update 2>/dev/null || true
echo "✅ 설치했어요: $DEST"
echo "   Finder에서 파일을 고르고 → 오른쪽 클릭 → 빠른 동작 → \"$NAME\""
echo "   메뉴에 안 보이면: 시스템 설정 → 키보드 → 키보드 단축키 → 서비스 → 파일 및 폴더에서 켜 주세요."
echo "   지우려면: scripts/install-finder-action.sh --remove"
