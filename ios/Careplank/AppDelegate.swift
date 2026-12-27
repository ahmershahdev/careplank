import UIKit
import WebKit
import LocalAuthentication

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = WorkspaceController()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}

/// Local-only companion. Cookies and page data remain in a nonpersistent WebKit store.
final class WorkspaceController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, UIDocumentPickerDelegate {
    private let origin = URL(string: "http://127.0.0.1:4310/")!
    private(set) lazy var web: WKWebView = {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = .all
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = self
        view.uiDelegate = self
        view.allowsBackForwardNavigationGestures = true
        return view
    }()
    private let offline = UIButton(type: .system)
    private(set) var privacyCover = UIView()
    var authenticate: (@escaping (Bool) -> Void) -> Void = WorkspaceController.authenticateDevice
    private var backgroundAt: Date?
    private var locked = false
    private var downloadTarget: URL?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.93, green: 0.96, blue: 0.99, alpha: 1)
        web.translatesAutoresizingMaskIntoConstraints = false
        offline.translatesAutoresizingMaskIntoConstraints = false
        offline.setTitle("Careplank is offline. Tap to reconnect.", for: .normal)
        offline.titleLabel?.numberOfLines = 0
        offline.addTarget(self, action: #selector(reconnect), for: .touchUpInside)
        offline.isHidden = true
        privacyCover.backgroundColor = UIColor(red: 0.06, green: 0.16, blue: 0.29, alpha: 1)
        privacyCover.translatesAutoresizingMaskIntoConstraints = false
        privacyCover.accessibilityViewIsModal = true
        privacyCover.isAccessibilityElement = true
        privacyCover.accessibilityLabel = "Workspace locked"
        privacyCover.isHidden = true
        view.addSubview(web); view.addSubview(offline); view.addSubview(privacyCover)
        NSLayoutConstraint.activate([
            web.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            offline.centerXAnchor.constraint(equalTo: view.centerXAnchor), offline.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            offline.widthAnchor.constraint(lessThanOrEqualTo: view.widthAnchor, multiplier: 0.85),
            privacyCover.topAnchor.constraint(equalTo: view.topAnchor), privacyCover.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            privacyCover.leadingAnchor.constraint(equalTo: view.leadingAnchor), privacyCover.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        NotificationCenter.default.addObserver(self, selector: #selector(background), name: UIApplication.willResignActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(active), name: UIApplication.didBecomeActiveNotification, object: nil)
        unlock { [weak self] in self?.reconnect() }
    }
    func local(_ url: URL?) -> Bool {
        guard let url else { return false }
        return url.scheme == origin.scheme && url.host == origin.host && url.port == origin.port && url.user == nil && url.password == nil
    }
    @objc private func reconnect() {
        offline.isHidden = true
        web.isHidden = true
        web.load(URLRequest(url: origin, cachePolicy: .reloadIgnoringLocalCacheData))
    }
    @objc private func background() { privacyCover.isHidden = false; backgroundAt = Date(); web.evaluateJavaScript("window.dispatchEvent(new Event('pagehide'))", completionHandler: nil) }
    func resumeRequest(for url: URL?) -> URLRequest? {
        guard let url, local(url), url.path.hasPrefix("/app/") else { return nil }
        return URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
    }
    func resumeWorkspace() {
        if let request = resumeRequest(for: web.url) {
            web.isHidden = true
            web.load(request)
        }
        privacyCover.isHidden = false
    }
    @objc func active() {
        guard !locked, let pausedAt = backgroundAt else { return }
        backgroundAt = nil
        if Date().timeIntervalSince(pausedAt) > 60 {
            unlock { [weak self] in self?.resumeWorkspace() }
        } else {
            resumeWorkspace()
        }
    }
    static func authenticateDevice(_ reply: @escaping (Bool) -> Void) {
        #if CAREPLANK_SYNTHETIC_TESTS && targetEnvironment(simulator)
        if !ProcessInfo.processInfo.arguments.contains("-test-platform-lock") {
            reply(true)
            return
        }
        #endif
        let context = LAContext()
        var error: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) else {
            reply((error as? LAError)?.code == .passcodeNotSet)
            return
        }
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Open your Careplank workspace") { success, _ in
            DispatchQueue.main.async { reply(success) }
        }
    }

    private func unlock(completion: @escaping () -> Void) {
        locked = true
        privacyCover.isHidden = false
        authenticate { [weak self] success in
            guard let self else { return }
            guard success else {
                let alert = UIAlertController(title: "Workspace locked", message: "Authenticate with your device to continue.", preferredStyle: .alert)
                alert.addAction(UIAlertAction(title: "Unlock", style: .default) { [weak self] _ in
                    self?.unlock(completion: completion)
                })
                self.present(alert, animated: true)
                return
            }
            self.locked = false
            self.backgroundAt = nil
            completion()
            self.privacyCover.isHidden = true
        }
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        #if CAREPLANK_SYNTHETIC_TESTS && targetEnvironment(simulator)
        print("Navigation policy local=\(local(url))")
        #endif
        if local(url) { decisionHandler(navigationAction.shouldPerformDownload ? .download : .allow); return }
        if navigationAction.navigationType == .linkActivated && ["https", "mailto"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
        decisionHandler(.cancel)
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        guard local(navigationResponse.response.url) else { decisionHandler(.cancel); return }
        let response = navigationResponse.response as? HTTPURLResponse
        if response?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased().hasPrefix("attachment") == true { decisionHandler(.download) }
        else { decisionHandler(navigationResponse.canShowMIMEType ? .allow : .cancel) }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        #if CAREPLANK_SYNTHETIC_TESTS && targetEnvironment(simulator)
        print("Provisional navigation failed: \((error as NSError).code)")
        #endif
        if (error as NSError).code != NSURLErrorCancelled {
            web.isHidden = true
            offline.isHidden = false
        }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        self.webView(webView, didFailProvisionalNavigation: navigation, withError: error)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        web.isHidden = true
        offline.isHidden = false
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        web.isHidden = false
        offline.isHidden = true
    }
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.host == "127.0.0.1" && origin.port == 4310 && origin.`protocol` == "http" && frame.isMainFrame ? .prompt : .deny)
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        guard local(response.url), response.expectedContentLength >= 0, response.expectedContentLength <= 2 * 1024 * 1024, downloadTarget == nil else { completionHandler(nil); return }
        let name = Self.documentName(suggestedFilename)
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        do { try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true); downloadTarget = directory.appendingPathComponent(name); completionHandler(downloadTarget) }
        catch { completionHandler(nil) }
    }
    static func documentName(_ suggested: String) -> String {
        let name = (suggested as NSString).lastPathComponent
        guard !["", ".", "..", "/"].contains(name),
              name.rangeOfCharacter(from: .controlCharacters) == nil else {
            return "careplank-document"
        }
        return name
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let downloadTarget else { return }
        let picker = UIDocumentPickerViewController(forExporting: [downloadTarget], asCopy: true)
        picker.delegate = self; present(picker, animated: true)
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) { clearTemporaryDownload() }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { clearTemporaryDownload() }
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { clearTemporaryDownload() }
    private func clearTemporaryDownload() { if let downloadTarget { try? FileManager.default.removeItem(at: downloadTarget); try? FileManager.default.removeItem(at: downloadTarget.deletingLastPathComponent()) }; downloadTarget = nil }
}
