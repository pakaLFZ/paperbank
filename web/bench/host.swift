// Opens one address of the paperbank web app in the Mac's own WebKit (the engine of the desktop app), in a window that is never shown, waits for the app's built-in benchmark to finish (window.paperbank.benchResult, web/src/bench/zoom.ts) and prints its result as JSON. Used by run.mjs; see spec/reader/benchmark.md.
import Cocoa
import WebKit

final class Loaded: NSObject, WKNavigationDelegate {
  var failure: String? = nil
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failure = error.localizedDescription }
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failure = error.localizedDescription }
}

let arguments = CommandLine.arguments
guard arguments.count >= 2, let address = URL(string: arguments[1]) else {
  FileHandle.standardError.write("usage: host <address> [seconds to wait] [width] [height]\n".data(using: .utf8)!)
  exit(64)
}
let patience = arguments.count > 2 ? Double(arguments[2]) ?? 90 : 90
let width = arguments.count > 3 ? Double(arguments[3]) ?? 1440 : 1440
let height = arguments.count > 4 ? Double(arguments[4]) ?? 900 : 900

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let frame = NSRect(x: 0, y: 0, width: width, height: height)
let window = NSWindow(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: false)
window.alphaValue = 0
window.ignoresMouseEvents = true
window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) - 1)
let configuration = WKWebViewConfiguration()
configuration.websiteDataStore = .nonPersistent()
let web = WKWebView(frame: frame, configuration: configuration)
// A window nobody can see would otherwise have its frames throttled.
let occlusion = Selector(("_setWindowOcclusionDetectionEnabled:"))
if web.responds(to: occlusion) {
  typealias Setter = @convention(c) (AnyObject, Selector, Bool) -> Void
  unsafeBitCast(web.method(for: occlusion), to: Setter.self)(web, occlusion, false)
}
let loaded = Loaded()
web.navigationDelegate = loaded
window.contentView = web
window.orderFrontRegardless()
web.load(URLRequest(url: address))

let began = Date()
var result: String? = nil
while result == nil && loaded.failure == nil && Date().timeIntervalSince(began) < patience {
  var answered = false
  web.evaluateJavaScript("JSON.stringify((window.paperbank && window.paperbank.benchResult) || null)") { value, _ in
    if let text = value as? String, text != "null" { result = text }
    answered = true
  }
  while !answered { RunLoop.current.run(until: Date().addingTimeInterval(0.01)) }
  RunLoop.current.run(until: Date().addingTimeInterval(0.25))
}
if let text = result {
  print(text)
  exit(0)
}
FileHandle.standardError.write((loaded.failure.map { "the page did not load: \($0)\n" } ?? "no result after \(Int(patience)) s\n").data(using: .utf8)!)
exit(2)
