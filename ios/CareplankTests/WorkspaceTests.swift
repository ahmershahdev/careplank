import XCTest
@testable import Careplank

final class WorkspaceTests: XCTestCase {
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
