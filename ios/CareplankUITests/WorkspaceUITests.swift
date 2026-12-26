import XCTest

final class WorkspaceUITests: XCTestCase {
    func testLocalSignInAndShortResume() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launch()
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout: 20))
        let signIn = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH[c] %@", "Sign in")).firstMatch
        XCTAssertTrue(signIn.waitForExistence(timeout: 30), app.debugDescription)
        signIn.tap()
        let password = app.secureTextFields.firstMatch
        XCTAssertTrue(password.waitForExistence(timeout: 15), app.debugDescription)
        XCTAssertTrue(app.links["Forgot password?"].exists)
        XCUIDevice.shared.press(.home)
        app.activate()
        XCTAssertTrue(password.waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Continue")).firstMatch.exists)
    }
}
