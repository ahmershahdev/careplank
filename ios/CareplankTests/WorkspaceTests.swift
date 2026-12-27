import XCTest
import WebKit
@testable import Careplank

final class WorkspaceTests: XCTestCase {
    @MainActor
    func testDeviceChallengeCoversWorkspaceUntilConfirmation() throws {
        let controller = WorkspaceController()
        var reply: ((Bool) -> Void)?
        controller.authenticate = { reply = $0 }
        controller.loadViewIfNeeded()
        XCTAssertFalse(controller.privacyCover.isHidden)
        XCTAssertTrue(controller.privacyCover.accessibilityViewIsModal)
        XCTAssertNil(controller.web.url)
        let confirm = try XCTUnwrap(reply)
        confirm(true)
        XCTAssertTrue(controller.privacyCover.isHidden)
    }

    @MainActor
    func testCancelledChallengeKeepsWorkspaceCovered() {
        let controller = WorkspaceController()
        controller.authenticate = { $0(false) }
        controller.loadViewIfNeeded()
        XCTAssertFalse(controller.privacyCover.isHidden)
        XCTAssertNil(controller.web.url)
        controller.active()
        XCTAssertFalse(controller.privacyCover.isHidden)
        XCTAssertNil(controller.web.url)
    }

    private let origin = URL(string: "http://127.0.0.1:4310/")!

    @MainActor
    private func wait(_ web: WKWebView, _ expression: String, timeout: TimeInterval = 20) async throws {
        let deadline = ProcessInfo.processInfo.systemUptime + timeout
        while ProcessInfo.processInfo.systemUptime < deadline {
            if !web.isLoading, let ready = try? await web.evaluateJavaScript("Boolean(\(expression))") as? Bool, ready {
                return
            }
            try await Task.sleep(nanoseconds: 200_000_000)
        }
        throw NSError(domain: "WorkspaceTests", code: 1, userInfo: [
            NSLocalizedDescriptionKey: "Timed out at \(web.url?.path ?? "none") waiting for \(expression)"
        ])
    }

    @MainActor
    private func signIn(_ controller: WorkspaceController, _ id: String) async throws {
        controller.loadViewIfNeeded()
        let web = controller.web
        // Each isolated store starts a fresh WebKit process on the simulator.
        try await wait(web, "document.querySelector('a[href=\"/login\"]')", timeout: 60)
        web.load(URLRequest(url: origin.appendingPathComponent("demo")))
        let selector = "document.querySelector('input[name=id][value=\(id)]')"
        try await wait(web, selector)
        _ = try await web.evaluateJavaScript("\(selector).form.submit(); true")
        try await wait(web, "location.pathname === '/app/overview'")
    }

    @MainActor
    private func visit(_ web: WKWebView, _ path: String, expecting condition: String) async throws {
        let url = try XCTUnwrap(URL(string: path, relativeTo: origin)?.absoluteURL)
        web.load(URLRequest(url: url))
        try await wait(web, "location.pathname === '\(url.path)' && (\(condition))")
    }

    @MainActor
    func testConcurrentWorkspacesKeepIndependentIdentities() async throws {
        let accounts = [
            ("patient4", "Synthetic Patient 4"), ("admin", "Casey Wilson"),
            ("caregiver", "Taylor Morgan"), ("clinician", "Dr. Maya Chen"),
            ("scheduler", "Sam Rivera"), ("records", "Jordan Quinn"),
            ("patient2", "Jamie Lee"), ("clinician2", "Dr. Elias Brooks"),
            ("clinician3", "Dr. Nora Patel"), ("patient3", "Synthetic Patient 3")
        ]
        var clients: [(WorkspaceController, String)] = []
        for count in [5, 10] {
            while clients.count < count {
                let (id, name) = accounts[clients.count]
                let controller = WorkspaceController()
                try await signIn(controller, id)
                clients.append((controller, name))
            }
            let url = try XCTUnwrap(URL(string: "/app/notifications?clients=\(count)", relativeTo: origin)?.absoluteURL)
            for (controller, _) in clients {
                XCTAssertFalse(controller.web.configuration.websiteDataStore.isPersistent)
                controller.web.load(URLRequest(url: url))
            }
            for (controller, name) in clients {
                try await wait(controller.web, """
                    location.href === '\(url.absoluteString)' &&
                    document.querySelector('.user-row strong')?.textContent === '\(name)'
                    """)
            }
        }
    }

    @MainActor
    func testSuspendedSessionCannotReturnToPrivateWorkspace() async throws {
        let patient = WorkspaceController()
        let admin = WorkspaceController()
        try await signIn(patient, "patient")
        try await signIn(admin, "admin")
        XCTAssertFalse(patient.web.configuration.websiteDataStore.isPersistent)
        XCTAssertFalse(patient.web.isHidden)
        _ = try await patient.web.evaluateJavaScript("window.beforePause = true")
        patient.resumeWorkspace()
        XCTAssertTrue(patient.web.isHidden)
        try await wait(patient.web, "location.pathname === '/app/overview' && !window.beforePause && document.querySelector('form[action=\"/action/logout\"]')")
        XCTAssertFalse(patient.web.isHidden)
        let visible = try await patient.web.evaluateJavaScript("document.cookie.split('; ').some(value => value.startsWith('careplank='))")
        XCTAssertEqual(visible as? Bool, false)
        let cookies = await patient.web.configuration.websiteDataStore.httpCookieStore.allCookies()
        XCTAssertTrue(cookies.contains { $0.isHTTPOnly && $0.domain == "127.0.0.1" })
        let caregiver = WorkspaceController()
        try await signIn(caregiver, "caregiver")
        let sharedRecord = "document.body.innerText.includes('Annual wellness visit')"
        try await visit(caregiver.web, "/app/records", expecting: sharedRecord)
        let revoke = "document.querySelector('form[action=\"/action/revoke\"] input[value=\"grant-1\"]')"
        try await visit(patient.web, "/app/sharing", expecting: revoke)
        _ = try await patient.web.evaluateJavaScript("\(revoke).form.submit(); true")
        try await wait(patient.web, "document.body.innerText.includes('Access revoked')")
        caregiver.resumeWorkspace()
        try await wait(caregiver.web, "location.pathname === '/app/records' && !(\(sharedRecord))")
        _ = try await caregiver.web.evaluateJavaScript("""
            fetch('/app/export/record-1').then(response => { window.exportStatus = response.status }); true
            """)
        try await wait(caregiver.web, "window.exportStatus === 403")

        try await visit(patient.web, "/app/consultation/visit-1", expecting: "document.querySelector('#camera-toggle')")
        _ = try await patient.web.evaluateJavaScript("""
            Object.defineProperty(navigator, 'mediaDevices', { value: {
                getUserMedia: async () => { throw new DOMException('Denied', 'NotAllowedError') }
            } });
            document.querySelector('#camera-toggle').click(); true
            """)
        try await wait(patient.web, "document.querySelector('#media-status').innerText.includes('Camera unavailable')")
        try await visit(patient.web, "/app/overview", expecting: "document.querySelector('form[action=\"/action/logout\"]')")
        let retry = try XCTUnwrap(patient.view.subviews.compactMap { $0 as? UIButton }.first)
        XCTAssertTrue(retry.isHidden)
        func interruptNavigation() async throws {
            var interrupted = try XCTUnwrap(patient.resumeRequest(for: patient.web.url))
            interrupted.setValue("disconnect", forHTTPHeaderField: "X-Careplank-Test")
            patient.web.load(interrupted)
            for _ in 0..<100 {
                if !retry.isHidden { break }
                try await Task.sleep(nanoseconds: 100_000_000)
            }
            XCTAssertFalse(retry.isHidden)
            XCTAssertTrue(patient.web.isHidden)
        }
        try await interruptNavigation()

        let clinician = WorkspaceController()
        try await signIn(clinician, "clinician")
        try await visit(clinician.web, "/app/messages?with=patient", expecting: "document.querySelector('.message-compose')")
        _ = try await clinician.web.evaluateJavaScript("""
            (() => {
                const form = document.querySelector('.message-compose');
                form.elements.body.value = 'Synthetic reconnect message';
                form.submit();
                return true;
            })()
            """)
        let received = """
            [...document.querySelectorAll('.message-stream .bubble p')].some(
                message => message.textContent === 'Synthetic reconnect message'
            )
            """
        try await wait(clinician.web, "location.search.includes('notice=message')")
        try await wait(clinician.web, received)
        patient.resumeWorkspace()
        try await wait(patient.web, "location.pathname === '/app/overview' && document.querySelector('form[action=\"/action/logout\"]')")
        try await visit(patient.web, "/app/notifications", expecting:
            "document.body.textContent.includes('You have a new care message.') && !document.body.textContent.includes('Synthetic reconnect message')")
        try await visit(patient.web, "/app/messages?with=clinician", expecting: received)
        try await interruptNavigation()

        admin.web.load(URLRequest(url: origin.appendingPathComponent("app/operations")))
        let target = "document.querySelector('form[action=\"/action/suspend-account\"] input[value=patient]')"
        try await wait(admin.web, target)
        _ = try await admin.web.evaluateJavaScript("""
            (() => {
                const form = \(target).form;
                form.elements.reason.value = 'Synthetic session recovery test';
                form.submit();
                return true;
            })()
            """)
        try await wait(admin.web, "document.querySelector('form[action=\"/action/reinstate-account\"] input[value=patient]')")
        patient.resumeWorkspace()
        XCTAssertTrue(patient.web.isHidden)
        try await wait(patient.web, "document.querySelector('#account-password')")
        XCTAssertEqual(patient.web.url?.path, "/login")
        XCTAssertFalse(patient.web.isHidden)
        XCTAssertTrue(retry.isHidden)
        // A connection can also fail after WebKit commits the new page.
        patient.webView(patient.web, didFail: nil, withError: URLError(.networkConnectionLost))
        XCTAssertTrue(patient.web.isHidden)
        XCTAssertFalse(retry.isHidden)
        patient.webView(patient.web, didFinish: nil)
        XCTAssertFalse(patient.web.isHidden)
        XCTAssertTrue(retry.isHidden)
        patient.webViewWebContentProcessDidTerminate(patient.web)
        XCTAssertTrue(patient.web.isHidden)
    }

    @MainActor
    func testLiveWorkspaceNavigation() async throws {
        let app = try XCTUnwrap(UIApplication.shared.delegate as? AppDelegate)
        let controller = try XCTUnwrap(app.window?.rootViewController as? WorkspaceController)
        let web = controller.web
        func waitForElement(_ selector: String) async throws {
            let query = "Boolean(document.querySelector(\"\(selector)\"))"
            for _ in 0..<100 {
                if let found = try? await web.evaluateJavaScript(query) as? Bool, found { return }
                try await Task.sleep(nanoseconds: 200_000_000)
            }
            XCTFail("Missing \(selector), path \(web.url?.path ?? "none"), loading \(web.isLoading), hidden \(web.isHidden)")
        }
        try await waitForElement("a[href='/login']")
        _ = try await web.evaluateJavaScript("document.querySelector(\"a[href='/login']\").click(); true")
        try await waitForElement("#account-password")
        XCTAssertEqual(web.url?.path, "/login")
        let reset = try await web.evaluateJavaScript("Boolean(document.querySelector(\"a[href='/forgot-password']\"))")
        XCTAssertEqual(reset as? Bool, true)
    }

    @MainActor
    func testPrivateResumeRequestsRevalidateWithTheServer() throws {
        let controller = WorkspaceController()
        XCTAssertFalse(controller.web.configuration.websiteDataStore.isPersistent)
        let url = try XCTUnwrap(URL(string: "http://127.0.0.1:4310/app/records"))
        let request = try XCTUnwrap(controller.resumeRequest(for: url))
        XCTAssertEqual(request.url, url)
        XCTAssertEqual(request.httpMethod, "GET")
        XCTAssertEqual(request.cachePolicy, .reloadIgnoringLocalCacheData)
        XCTAssertNil(controller.resumeRequest(for: URL(string: "http://127.0.0.1:4310/login")))
        XCTAssertNil(controller.resumeRequest(for: URL(string: "https://example.invalid/app/records")))
        XCTAssertNil(controller.resumeRequest(for: nil))
    }

    @MainActor
    func testOnlyLocalWorkspaceOriginIsAccepted() {
        let controller = WorkspaceController()
        XCTAssertTrue(controller.local(URL(string: "http://127.0.0.1:4310/login")))
        XCTAssertFalse(controller.local(nil))
        for url in [
            "https://127.0.0.1:4310", "http://localhost:4310", "http://127.0.0.1:8080",
            "http://example@127.0.0.1:4310", "file:///example"
        ] {
            XCTAssertFalse(controller.local(URL(string: url)), url)
        }
    }

    @MainActor
    func testExportUsesOnlyASafeLeafName() {
        XCTAssertEqual(WorkspaceController.documentName("folder/record.pdf"), "record.pdf")
        for invalid in ["", ".", "..", "/", "bad\nname"] {
            XCTAssertEqual(WorkspaceController.documentName(invalid), "careplank-document")
        }
    }
}
