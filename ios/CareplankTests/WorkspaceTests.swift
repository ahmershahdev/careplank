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

    @MainActor
    func testSuspendedSessionCannotReturnToPrivateWorkspace() async throws {
        let patient = WorkspaceController()
        let admin = WorkspaceController()
        let origin = URL(string: "http://127.0.0.1:4310/")!

        func wait(_ web: WKWebView, _ expression: String) async throws {
            for _ in 0..<100 {
                if !web.isLoading, let ready = try? await web.evaluateJavaScript("Boolean(\(expression))") as? Bool, ready {
                    return
                }
                try await Task.sleep(nanoseconds: 200_000_000)
            }
            throw NSError(domain: "WorkspaceTests", code: 1, userInfo: [
                NSLocalizedDescriptionKey: "Timed out at \(web.url?.path ?? "none") waiting for \(expression)"
            ])
        }

        func signIn(_ controller: WorkspaceController, _ id: String) async throws {
            controller.loadViewIfNeeded()
            let web = controller.web
            try await wait(web, "document.querySelector('a[href=\"/login\"]')")
            web.load(URLRequest(url: origin.appendingPathComponent("demo")))
            let selector = "document.querySelector('input[name=id][value=\(id)]')"
            try await wait(web, selector)
            _ = try await web.evaluateJavaScript("\(selector).form.submit(); true")
            try await wait(web, "location.pathname === '/app/overview'")
        }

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
        let retry = try XCTUnwrap(patient.view.subviews.compactMap { $0 as? UIButton }.first)
        XCTAssertTrue(retry.isHidden)
        var interrupted = try XCTUnwrap(patient.resumeRequest(for: patient.web.url))
        interrupted.setValue("disconnect", forHTTPHeaderField: "X-Careplank-Test")
        patient.web.load(interrupted)
        for _ in 0..<100 {
            if !retry.isHidden { break }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        XCTAssertFalse(retry.isHidden)
        XCTAssertTrue(patient.web.isHidden)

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
