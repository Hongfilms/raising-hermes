// 🪽 책상 위의 주민 — 맥 화면 구석에 늘 떠 있는 작은 창.
// 투명하고 테두리 없는 창에 게임의 "펫 화면"(http://localhost:5173/?pet=<프로필>)을 띄운다.
// 화면 쪽에서 창을 옮기고(move) 키우고 줄이고(size) 닫는다(quit) — window.webkit.messageHandlers.pet
import Cocoa
import WebKit

final class PetWindow: NSWindow {
  // 테두리 없는 창은 기본적으로 글자를 못 받는다 → 대화 입력을 위해 열어 준다
  override var canBecomeKey: Bool { true }
  override var canBecomeMain: Bool { false }
}

final class Bridge: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
  weak var window: NSWindow?
  weak var web: WKWebView?
  let url: URL

  init(url: URL) { self.url = url }

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    guard let body = message.body as? [String: Any], let window = window else { return }
    switch body["type"] as? String {
    case "move":
      let dx = (body["dx"] as? Double) ?? 0, dy = (body["dy"] as? Double) ?? 0
      var o = window.frame.origin
      o.x += dx
      o.y -= dy
      window.setFrameOrigin(o)
      save()
    case "size":
      // 발끝(창 아래 가운데)이 제자리에 있도록 위로·양옆으로 키운다
      let w = max(120, min(520, (body["w"] as? Double) ?? 180)), h = max(120, min(720, (body["h"] as? Double) ?? 220))
      var f = window.frame
      f.origin.x += (f.width - w) / 2
      f.size = NSSize(width: w, height: h)
      if let s = window.screen?.visibleFrame {
        f.origin.x = min(max(f.origin.x, s.minX), s.maxX - w)
        f.origin.y = min(max(f.origin.y, s.minY), s.maxY - h)
      }
      window.setFrame(f, display: true, animate: false)
    case "open":
      if let s = body["url"] as? String, let u = URL(string: s), u.host == "localhost" { NSWorkspace.shared.open(u) }
    case "quit":
      NSApp.terminate(nil)
    default: break
    }
  }

  func save() {
    guard let o = window?.frame.origin else { return }
    UserDefaults.standard.set([o.x, o.y], forKey: "origin")
  }

  // 게임이 아직 안 켜져 있으면 잠깐 뒤에 다시 연다
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
      guard let self = self else { return }
      self.web?.load(URLRequest(url: self.url))
    }
  }
}

let profile = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "ohmyhermes"
let port = ProcessInfo.processInfo.environment["OMH_APP_PORT"] ?? "5173"
guard profile.range(of: "^[a-z0-9]+$", options: .regularExpression) != nil, let url = URL(string: "http://localhost:\(port)/?pet=\(profile)") else {
  FileHandle.standardError.write("프로필 이름이 이상해요\n".data(using: .utf8)!)
  exit(1)
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory) // 독에 아이콘을 만들지 않는다

let size = NSSize(width: 180, height: 220)
let screen = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
var origin = NSPoint(x: screen.maxX - size.width - 24, y: screen.minY + 12)
if let saved = UserDefaults.standard.array(forKey: "origin") as? [Double], saved.count == 2,
   NSScreen.screens.contains(where: { $0.visibleFrame.insetBy(dx: -40, dy: -40).contains(NSPoint(x: saved[0] + 60, y: saved[1] + 60)) }) {
  origin = NSPoint(x: saved[0], y: saved[1])
}

let window = PetWindow(contentRect: NSRect(origin: origin, size: size), styleMask: [.borderless], backing: .buffered, defer: false)
window.isOpaque = false
window.backgroundColor = .clear
window.hasShadow = false
window.level = .floating
window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
window.isReleasedWhenClosed = false

let bridge = Bridge(url: url)
let config = WKWebViewConfiguration()
config.userContentController.add(bridge, name: "pet")
let web = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: config)
web.setValue(false, forKey: "drawsBackground") // 투명 배경
web.autoresizingMask = [.width, .height]
web.navigationDelegate = bridge
bridge.window = window
bridge.web = web
window.contentView = web
web.load(URLRequest(url: url))
window.orderFrontRegardless()
app.run()
