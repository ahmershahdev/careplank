import XCTest

final class WorkspaceUITests: XCTestCase {
    func testNativeWorkspaceSurvivesShortResume() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launch()
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout: 20))
        XCTAssertTrue(app.links.matching(NSPredicate(format: "label BEGINSWITH[c] %@", "Sign in")).firstMatch.waitForExistence(timeout: 25), app.debugDescription)
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 10) || app.state == .runningBackgroundSuspended)
        app.activate()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(web.waitForExistence(timeout: 10))
        XCTAssertTrue(app.links.matching(NSPredicate(format: "label BEGINSWITH[c] %@", "Sign in")).firstMatch.waitForExistence(timeout: 25), app.debugDescription)
        XCTAssertFalse(app.buttons["Careplank is offline. Tap to reconnect."].exists)
    }
}
