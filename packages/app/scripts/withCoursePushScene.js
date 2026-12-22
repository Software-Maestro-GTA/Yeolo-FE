/**
 * @file withCoursePushScene.js
 * @description Delivers UIKit's scene cold-start notification response to Firebase Messaging.
 */
const { withAppDelegate, withBaseMod } = require('expo/config-plugins');

const EXPO_SCENE = 'EXExpoAppSceneDelegate';
const COURSE_PUSH_SCENE = 'YeoloCoursePushSceneDelegate';

const sceneDelegate = `
#if os(iOS)
import UserNotifications

@objc(${COURSE_PUSH_SCENE})
class ${COURSE_PUSH_SCENE}: ExpoAppSceneDelegate {
  override func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    // UIKit supplies the tapped notification here when a scene starts cold.
    if let response = connectionOptions.notificationResponse,
      response.actionIdentifier == UNNotificationDefaultActionIdentifier,
      response.notification.request.content.userInfo["gcm.message_id"] != nil
    {
      let center = UNUserNotificationCenter.current()
      center.delegate?.userNotificationCenter?(
        center,
        didReceive: response,
        withCompletionHandler: {}
      )
    }
    super.scene(scene, willConnectTo: session, options: connectionOptions)
  }
}
#endif
`;

function windowScene(plist) {
  return plist.UIApplicationSceneManifest?.UISceneConfigurations
    ?.UIWindowSceneSessionRoleApplication?.[0];
}

/** Keeps Expo's scene lifecycle and forwards the cold-start FCM interaction. */
module.exports = function withCoursePushScene(config) {
  const withDelegate = withAppDelegate(config, (current) => {
    if (
      current.modResults.language === 'swift' &&
      !current.modResults.contents.includes(`class ${COURSE_PUSH_SCENE}:`)
    ) {
      current.modResults.contents += sceneDelegate;
    }
    return current;
  });

  return withBaseMod(withDelegate, {
    platform: 'ios',
    mod: 'infoPlist',
    isIntrospective: true,
    action: async (current) => {
      // Restore the Expo delegate before Expo validates a repeated prebuild.
      const existing = windowScene(current.modResults);
      if (existing?.UISceneDelegateClassName === COURSE_PUSH_SCENE) {
        existing.UISceneDelegateClassName = EXPO_SCENE;
      }
      const result = await current.modRequest.nextMod(current);
      const scene = windowScene(result.modResults);
      if (scene?.UISceneDelegateClassName === EXPO_SCENE) {
        // The Expo plugin reuses its manifest object across invocations.
        const manifest = structuredClone(
          result.modResults.UIApplicationSceneManifest,
        );
        windowScene({
          UIApplicationSceneManifest: manifest,
        }).UISceneDelegateClassName = COURSE_PUSH_SCENE;
        result.modResults.UIApplicationSceneManifest = manifest;
      }
      return result;
    },
  });
};
