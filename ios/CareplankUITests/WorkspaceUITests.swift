import XCTest

final class WorkspaceUITests: XCTestCase {
    func testLocalSignInAndShortResume() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launch()
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout: 20))
        let signIn = web.links["Sign in"].firstMatch
        XCTAssertTrue(signIn.waitForExistence(timeout: 20))
        signIn.tap()
        let password = web.secureTextFields.firstMatch
        XCTAssertTrue(password.waitForExistence(timeout: 15))
        XCTAssertTrue(web.links["Forgot password?"].exists)
        XCUIDevice.shared.press(.home)
        app.activate()
        XCTAssertTrue(password.waitForExistence(timeout: 10))
        XCTAssertTrue(web.buttons["Continue"].exists)
    }
}
