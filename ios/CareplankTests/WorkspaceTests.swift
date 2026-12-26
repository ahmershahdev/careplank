import XCTest
import WebKit
@testable import Careplank

final class WorkspaceTests: XCTestCase {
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
