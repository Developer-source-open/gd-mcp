#include <Geode/Geode.hpp>
#include <Geode/modify/PlayLayer.hpp>
#include <matjson.hpp>

#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <cerrno>
#include <cctype>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <future>
#include <memory>
#include <optional>
#include <sstream>
#include <string>
#include <string_view>
#include <thread>
#include <unordered_map>
#include <utility>

using namespace geode::prelude;

namespace {

constexpr int DEFAULT_PORT = 31337;
constexpr int MAX_BODY_BYTES = 64 * 1024;
constexpr int MAIN_THREAD_TIMEOUT_SECONDS = 5;
constexpr int MOUSE_TOUCH_ID = 4242;

std::atomic<bool> g_running{false};
std::atomic<int> g_serverFd{-1};
std::atomic<int> g_pendingLevelId{0};
std::atomic<double> g_pendingSince{0.0};
std::atomic<int> g_buttonGeneration[2][3]{};
int g_port = DEFAULT_PORT;

std::string toLower(std::string value) {
    for (char& c : value) {
        c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    }
    return value;
}

std::string trim(std::string value) {
    size_t start = value.find_first_not_of(" \t\r\n");
    if (start == std::string::npos) return "";
    size_t end = value.find_last_not_of(" \t\r\n");
    return value.substr(start, end - start + 1);
}

double nowSeconds() {
    using namespace std::chrono;
    return duration<double>(steady_clock::now().time_since_epoch()).count();
}

matjson::Value fail(std::string const& message) {
    return matjson::makeObject({{"ok", false}, {"error", message}});
}

matjson::Value success(std::string const& action) {
    return matjson::makeObject({{"ok", true}, {"action", action}});
}

std::optional<std::string> getString(matjson::Value const& object, std::string_view key) {
    auto entry = object.get(key);
    if (entry.isErr()) return std::nullopt;
    auto value = entry.unwrap().asString();
    if (value.isErr()) return std::nullopt;
    return value.unwrap();
}

std::optional<double> getNumber(matjson::Value const& object, std::string_view key) {
    auto entry = object.get(key);
    if (entry.isErr()) return std::nullopt;
    auto value = entry.unwrap().asDouble();
    if (value.isErr()) return std::nullopt;
    return value.unwrap();
}

std::optional<int> getInt(matjson::Value const& object, std::string_view key) {
    auto value = getNumber(object, key);
    if (!value || !std::isfinite(*value) || *value < -2147483648.0 || *value > 2147483647.0) {
        return std::nullopt;
    }
    return static_cast<int>(*value);
}

std::optional<bool> getBool(matjson::Value const& object, std::string_view key) {
    auto entry = object.get(key);
    if (entry.isErr()) return std::nullopt;
    auto value = entry.unwrap().asBool();
    if (value.isErr()) return std::nullopt;
    return value.unwrap();
}

int buttonFromName(std::string name) {
    std::string key = toLower(trim(name));
    if (key == "jump") return static_cast<int>(PlayerButton::Jump);
    if (key == "left") return static_cast<int>(PlayerButton::Left);
    if (key == "right") return static_cast<int>(PlayerButton::Right);
    return 0;
}

std::string buttonName(int button) {
    if (button == static_cast<int>(PlayerButton::Jump)) return "jump";
    if (button == static_cast<int>(PlayerButton::Left)) return "left";
    if (button == static_cast<int>(PlayerButton::Right)) return "right";
    return "unknown";
}

int buttonSlot(int button) {
    if (button == static_cast<int>(PlayerButton::Jump)) return 0;
    if (button == static_cast<int>(PlayerButton::Left)) return 1;
    return 2;
}

std::optional<cocos2d::enumKeyCodes> keyFromName(std::string const& raw) {
    std::string key = toLower(trim(raw));
    if (key == " " || key == "space") return cocos2d::KEY_Space;
    if (key == "enter" || key == "return") return cocos2d::KEY_Enter;
    if (key == "escape" || key == "esc") return cocos2d::KEY_Escape;
    if (key == "tab") return cocos2d::KEY_Tab;
    if (key == "backspace") return cocos2d::KEY_Backspace;
    if (key == "delete" || key == "del") return cocos2d::KEY_Delete;
    if (key == "insert" || key == "ins") return cocos2d::KEY_Insert;
    if (key == "home") return cocos2d::KEY_Home;
    if (key == "end") return cocos2d::KEY_End;
    if (key == "pageup" || key == "pgup") return cocos2d::KEY_PageUp;
    if (key == "pagedown" || key == "pgdn") return cocos2d::KEY_PageDown;
    if (key == "up" || key == "arrowup") return cocos2d::KEY_Up;
    if (key == "down" || key == "arrowdown") return cocos2d::KEY_Down;
    if (key == "left" || key == "arrowleft") return cocos2d::KEY_Left;
    if (key == "right" || key == "arrowright") return cocos2d::KEY_Right;
    if (key == "shift") return cocos2d::KEY_Shift;
    if (key == "ctrl" || key == "control") return cocos2d::KEY_Control;
    if (key == "alt" || key == "option") return cocos2d::KEY_Alt;
    if (key == "capslock") return cocos2d::KEY_CapsLock;
    if (key == "pause") return cocos2d::KEY_Pause;
    if (key == "plus") return cocos2d::KEY_OEMEqual;
    if (key == "minus") return cocos2d::KEY_OEMMinus;
    if (key == "comma") return cocos2d::KEY_OEMComma;
    if (key == "period") return cocos2d::KEY_OEMPeriod;
    if (key == "slash") return cocos2d::KEY_Slash;
    if (key == "backslash") return cocos2d::KEY_Backslash;
    if (key == "semicolon") return cocos2d::KEY_Semicolon;
    if (key == "apostrophe") return cocos2d::KEY_Apostrophe;
    if (key == "grave") return cocos2d::KEY_GraveAccent;
    if (key == "bracketleft") return cocos2d::KEY_LeftBracket;
    if (key == "bracketright") return cocos2d::KEY_RightBracket;
    if (key.size() == 1) {
        char c = key[0];
        if (c >= 'a' && c <= 'z') {
            return static_cast<cocos2d::enumKeyCodes>(static_cast<int>(cocos2d::KEY_A) + (c - 'a'));
        }
        if (c >= '0' && c <= '9') {
            return static_cast<cocos2d::enumKeyCodes>(static_cast<int>(cocos2d::KEY_Zero) + (c - '0'));
        }
    }
    if (key.size() >= 2 && key.size() <= 3 && key[0] == 'f') {
        try {
            int number = std::stoi(key.substr(1));
            if (number >= 1 && number <= 24) {
                return static_cast<cocos2d::enumKeyCodes>(static_cast<int>(cocos2d::KEY_F1) + number - 1);
            }
        } catch (...) {
            return std::nullopt;
        }
    }
    return std::nullopt;
}

struct KeyChord {
    cocos2d::enumKeyCodes key;
    bool shift;
};

std::optional<KeyChord> charToChord(char c) {
    if (c >= 'a' && c <= 'z') {
        return KeyChord{static_cast<cocos2d::enumKeyCodes>(static_cast<int>(cocos2d::KEY_A) + (c - 'a')), false};
    }
    if (c >= 'A' && c <= 'Z') {
        return KeyChord{static_cast<cocos2d::enumKeyCodes>(static_cast<int>(cocos2d::KEY_A) + (c - 'A')), true};
    }
    if (c >= '0' && c <= '9') {
        return KeyChord{static_cast<cocos2d::enumKeyCodes>(static_cast<int>(cocos2d::KEY_Zero) + (c - '0')), false};
    }
    if (c == ' ') return KeyChord{cocos2d::KEY_Space, false};
    if (c == '\n') return KeyChord{cocos2d::KEY_Enter, false};
    if (c == '\t') return KeyChord{cocos2d::KEY_Tab, false};
    switch (c) {
        case '-': return KeyChord{cocos2d::KEY_OEMMinus, false};
        case '_': return KeyChord{cocos2d::KEY_OEMMinus, true};
        case '=': return KeyChord{cocos2d::KEY_OEMEqual, false};
        case '+': return KeyChord{cocos2d::KEY_OEMEqual, true};
        case ',': return KeyChord{cocos2d::KEY_OEMComma, false};
        case '<': return KeyChord{cocos2d::KEY_OEMComma, true};
        case '.': return KeyChord{cocos2d::KEY_OEMPeriod, false};
        case '>': return KeyChord{cocos2d::KEY_OEMPeriod, true};
        case '/': return KeyChord{cocos2d::KEY_Slash, false};
        case '?': return KeyChord{cocos2d::KEY_Slash, true};
        case ';': return KeyChord{cocos2d::KEY_Semicolon, false};
        case ':': return KeyChord{cocos2d::KEY_Semicolon, true};
        case '\'': return KeyChord{cocos2d::KEY_Apostrophe, false};
        case '"': return KeyChord{cocos2d::KEY_Apostrophe, true};
        case '[': return KeyChord{cocos2d::KEY_LeftBracket, false};
        case '{': return KeyChord{cocos2d::KEY_LeftBracket, true};
        case ']': return KeyChord{cocos2d::KEY_RightBracket, false};
        case '}': return KeyChord{cocos2d::KEY_RightBracket, true};
        case '\\': return KeyChord{cocos2d::KEY_Backslash, false};
        case '|': return KeyChord{cocos2d::KEY_Backslash, true};
        case '`': return KeyChord{cocos2d::KEY_GraveAccent, false};
        case '~': return KeyChord{cocos2d::KEY_GraveAccent, true};
        case '!': return KeyChord{cocos2d::KEY_One, true};
        case '@': return KeyChord{cocos2d::KEY_Two, true};
        case '#': return KeyChord{cocos2d::KEY_Three, true};
        case '$': return KeyChord{cocos2d::KEY_Four, true};
        case '%': return KeyChord{cocos2d::KEY_Five, true};
        case '^': return KeyChord{cocos2d::KEY_Six, true};
        case '&': return KeyChord{cocos2d::KEY_Seven, true};
        case '*': return KeyChord{cocos2d::KEY_Eight, true};
        case '(': return KeyChord{cocos2d::KEY_Nine, true};
        case ')': return KeyChord{cocos2d::KEY_Zero, true};
        default: return std::nullopt;
    }
}

matjson::Value levelJson(GJGameLevel* level) {
    return matjson::makeObject({
        {"id", static_cast<int>(level->m_levelID)},
        {"name", level->m_levelName},
        {"creator", level->m_creatorName},
        {"difficulty", static_cast<int>(level->m_difficulty)},
        {"stars", static_cast<int>(level->m_stars)},
        {"attempts", static_cast<int>(level->m_attempts)},
        {"normal_percent", static_cast<int>(level->m_normalPercent)},
        {"practice_percent", level->m_practicePercent},
        {"song_id", level->m_songID},
        {"audio_track", level->m_audioTrack},
        {"level_type", static_cast<int>(level->m_levelType)}
    });
}

matjson::Value playerJson(PlayerObject* player) {
    if (!player) return matjson::Value(nullptr);
    auto position = player->getPosition();
    std::string vehicle = "cube";
    if (player->m_isShip) vehicle = "ship";
    else if (player->m_isBird) vehicle = "ufo";
    else if (player->m_isBall) vehicle = "ball";
    else if (player->m_isDart) vehicle = "wave";
    else if (player->m_isRobot) vehicle = "robot";
    else if (player->m_isSpider) vehicle = "spider";
    else if (player->m_isSwing) vehicle = "swing";
    return matjson::makeObject({
        {"x", position.x},
        {"y", position.y},
        {"alive", !player->m_isDead},
        {"vehicle", vehicle},
        {"upside_down", player->m_isUpsideDown},
        {"y_velocity", player->m_yVelocity},
        {"speed", static_cast<double>(player->m_playerSpeed)},
        {"speed_multiplier", player->m_speedMultiplier},
        {"ignore_damage", player->m_ignoreDamage}
    });
}

matjson::Value buildState() {
    auto result = matjson::makeObject({{"ok", true}});
    auto* manager = GameManager::sharedState();
    auto* playLayer = PlayLayer::get();
    auto* editorLayer = LevelEditorLayer::get();
    std::string mode = "other";
    if (playLayer && editorLayer) mode = "editor_playtest";
    else if (playLayer) mode = "playing";
    else if (editorLayer) mode = "editor";
    else if (manager && manager->m_menuLayer) mode = "menu";
    else if (manager && manager->m_gameLayer) mode = "playing";
    result["mode"] = mode;
    if (manager) {
        result["scene_enum"] = manager->m_sceneEnum;
        result["has_menu_layer"] = manager->m_menuLayer != nullptr;
    }
    result["pending_level_id"] = g_pendingLevelId.load();
    if (playLayer) {
        result["playing"] = matjson::makeObject({
            {"paused", playLayer->m_isPaused},
            {"percent", playLayer->getCurrentPercent()},
            {"percent_int", playLayer->getCurrentPercentInt()},
            {"attempts", playLayer->m_attempts},
            {"clicks", playLayer->m_clicks},
            {"practice", playLayer->m_isPracticeMode},
            {"platformer", playLayer->m_isPlatformer},
            {"noclip", playLayer->m_isIgnoreDamageEnabled || playLayer->m_ignoreDamage},
            {"completed", playLayer->m_hasCompletedLevel},
            {"attempt_time", playLayer->m_attemptTime},
            {"best_attempt_time", playLayer->m_bestAttemptTime},
            {"checkpoints", playLayer->m_checkpointArray ? static_cast<int>(playLayer->m_checkpointArray->count()) : 0}
        });
        if (playLayer->m_level) result["level"] = levelJson(playLayer->m_level);
        result["player1"] = playerJson(playLayer->m_player1);
        if (playLayer->m_player2) result["player2"] = playerJson(playLayer->m_player2);
    }
    if (editorLayer) {
        auto* editorUi = editorLayer->m_editorUI;
        result["editor"] = matjson::makeObject({
            {"undo_objects", editorLayer->m_undoObjects ? static_cast<int>(editorLayer->m_undoObjects->count()) : 0},
            {"redo_objects", editorLayer->m_redoObjects ? static_cast<int>(editorLayer->m_redoObjects->count()) : 0},
            {"selected_objects", editorUi && editorUi->m_selectedObjects ? static_cast<int>(editorUi->m_selectedObjects->count()) : 0},
            {"level_string_bytes", static_cast<int>(editorLayer->m_levelString.size())}
        });
        if (!playLayer && editorLayer->m_level) result["level"] = levelJson(editorLayer->m_level);
    }
    return result;
}

GJGameLevel* findLevel(int id) {
    auto* level = LevelTools::getLevel(id, false);
    if (!level) {
        if (auto* manager = GameLevelManager::get()) level = manager->getSavedLevel(id);
    }
    if (!level && id >= 1 && id <= 22) {
        if (auto* manager = GameLevelManager::get()) level = manager->getMainLevel(id, false);
    }
    return level;
}

class DownloadBridge : public LevelDownloadDelegate {
public:
    LevelDownloadDelegate* previous = nullptr;

    void levelDownloadFinished(GJGameLevel* level) override {
        auto* manager = GameLevelManager::get();
        if (manager && manager->m_levelDownloadDelegate == this) {
            manager->m_levelDownloadDelegate = previous;
        }
        previous = nullptr;
        g_pendingLevelId = 0;
        g_pendingSince = 0.0;
        if (!level) return;
        auto* scene = PlayLayer::scene(level, false);
        if (scene) cocos2d::CCDirector::sharedDirector()->replaceScene(scene);
    }

    void levelDownloadFailed(int response) override {
        auto* manager = GameLevelManager::get();
        if (manager && manager->m_levelDownloadDelegate == this) {
            manager->m_levelDownloadDelegate = previous;
        }
        previous = nullptr;
        g_pendingLevelId = 0;
        g_pendingSince = 0.0;
        geode::log::warn("GD MCP Control: level download failed with response {}", response);
    }
};

DownloadBridge g_downloadBridge;

int nextTouchId() {
    static std::atomic<int> counter{1000};
    return ++counter;
}

bool mouseEvent(int id, float nx, float ny, int phase, double timestamp) {
    auto* director = cocos2d::CCDirector::sharedDirector();
    if (!director) return false;
    auto* view = director->getOpenGLView();
    if (!view) return false;
    auto winSize = director->getWinSize();
    cocos2d::CCPoint design{nx * winSize.width, (1.0f - ny) * winSize.height};
    auto viewPoint = director->convertToUI(design);
    float x = viewPoint.x;
    float y = viewPoint.y;
    int touchId = id;
    if (phase == 0) view->handleTouchesBegin(1, &touchId, &x, &y, timestamp);
    else if (phase == 1) view->handleTouchesMove(1, &touchId, &x, &y, timestamp);
    else view->handleTouchesEnd(1, &touchId, &x, &y, timestamp);
    return true;
}

void scheduleMouseEvent(int id, float nx, float ny, int phase, int delayMs) {
    std::thread([id, nx, ny, phase, delayMs]() {
        std::this_thread::sleep_for(std::chrono::milliseconds(delayMs));
        geode::queueInMainThread([id, nx, ny, phase]() {
            mouseEvent(id, nx, ny, phase, nowSeconds());
        });
    }).detach();
}

void scheduleButtonRelease(int button, bool isPlayer1, int delayMs, int generation) {
    std::thread([button, isPlayer1, delayMs, generation]() {
        std::this_thread::sleep_for(std::chrono::milliseconds(delayMs));
        geode::queueInMainThread([button, isPlayer1, generation]() {
            int playerIndex = isPlayer1 ? 0 : 1;
            if (g_buttonGeneration[playerIndex][buttonSlot(button)].load() != generation) return;
            if (auto* playLayer = PlayLayer::get()) {
                playLayer->handleButton(false, button, isPlayer1);
            }
        });
    }).detach();
}

matjson::Value executeCommand(matjson::Value const& request) {
    if (!request.isObject()) return fail("Request body must be a JSON object.");
    auto actionValue = getString(request, "action");
    if (!actionValue) return fail("Missing or invalid 'action'.");
    std::string const action = *actionValue;

    if (action == "status") return buildState();

    if (action == "press" || action == "release" || action == "tap") {
        auto buttonValue = getString(request, "button");
        if (!buttonValue) return fail("'button' is required for " + action + ". Use jump, left, or right.");
        int button = buttonFromName(*buttonValue);
        if (button == 0) return fail("Unknown button '" + *buttonValue + "'. Use jump, left, or right.");
        int player = getInt(request, "player").value_or(1);
        if (player != 1 && player != 2) return fail("'player' must be 1 or 2.");
        auto* playLayer = PlayLayer::get();
        if (!playLayer) return fail("No level is being played. Use load_level first or start a playtest in the editor.");
        if (player == 2 && !playLayer->m_player2) return fail("Player 2 is not active. Use player 1 or enable two-player mode.");
        bool isPlayer1 = player == 1;
        int playerIndex = isPlayer1 ? 0 : 1;
        int slot = buttonSlot(button);
        if (action == "press") {
            g_buttonGeneration[playerIndex][slot]++;
            playLayer->handleButton(true, button, isPlayer1);
            auto result = success(action);
            result["button"] = buttonName(button);
            result["player"] = player;
            return result;
        }
        if (action == "release") {
            g_buttonGeneration[playerIndex][slot]++;
            playLayer->handleButton(false, button, isPlayer1);
            auto result = success(action);
            result["button"] = buttonName(button);
            result["player"] = player;
            return result;
        }
        int duration = std::clamp(getInt(request, "duration_ms").value_or(50), 10, 2000);
        int generation = ++g_buttonGeneration[playerIndex][slot];
        playLayer->handleButton(true, button, isPlayer1);
        scheduleButtonRelease(button, isPlayer1, duration, generation);
        auto result = success(action);
        result["button"] = buttonName(button);
        result["player"] = player;
        result["duration_ms"] = duration;
        return result;
    }

    if (action == "release_all") {
        auto* playLayer = PlayLayer::get();
        if (!playLayer) return fail("No level is being played.");
        for (int playerIndex = 0; playerIndex < 2; ++playerIndex) {
            for (int slot = 0; slot < 3; ++slot) {
                g_buttonGeneration[playerIndex][slot]++;
            }
        }
        playLayer->releaseAllPlayerButtons();
        return success(action);
    }

    if (action == "pause" || action == "resume") {
        auto* playLayer = PlayLayer::get();
        if (!playLayer) return fail("No level is being played.");
        if (action == "pause") {
            if (!playLayer->m_isPaused) playLayer->pauseGame(false);
        } else {
            if (playLayer->m_isPaused) playLayer->resume();
        }
        auto result = success(action);
        result["paused"] = playLayer->m_isPaused;
        return result;
    }

    if (action == "restart" || action == "reset") {
        auto* playLayer = PlayLayer::get();
        if (!playLayer) return fail("No level is being played.");
        if (action == "restart") playLayer->resetLevelFromStart();
        else playLayer->resetLevel();
        return success(action);
    }

    if (action == "quit") {
        if (auto* playLayer = PlayLayer::get()) {
            playLayer->onQuit();
            return success(action);
        }
        if (LevelEditorLayer::get()) {
            cocos2d::CCDirector::sharedDirector()->replaceScene(MenuLayer::scene(false));
            return success(action);
        }
        if (auto* manager = GameManager::sharedState(); manager && manager->m_menuLayer) {
            auto result = success(action);
            result["status"] = "already_in_menu";
            return result;
        }
        return fail("Nothing to quit. No level or editor is open.");
    }

    if (action == "practice" || action == "noclip") {
        auto* playLayer = PlayLayer::get();
        if (!playLayer) return fail("No level is being played.");
        auto enabledValue = getBool(request, "enabled");
        if (action == "practice") {
            bool enabled = enabledValue.value_or(!playLayer->m_isPracticeMode);
            if (playLayer->m_isPracticeMode != enabled) playLayer->togglePracticeMode(enabled);
            auto result = success(action);
            result["practice"] = playLayer->m_isPracticeMode;
            return result;
        }
        bool enabled = enabledValue.value_or(!(playLayer->m_isIgnoreDamageEnabled || playLayer->m_ignoreDamage));
        playLayer->m_ignoreDamage = enabled;
        playLayer->m_isIgnoreDamageEnabled = enabled;
        if (playLayer->m_player1) playLayer->m_player1->m_ignoreDamage = enabled;
        if (playLayer->m_player2) playLayer->m_player2->m_ignoreDamage = enabled;
        auto result = success(action);
        result["noclip"] = enabled;
        return result;
    }

    if (action == "speed") {
        auto speedValue = getNumber(request, "speed");
        if (!speedValue || *speedValue < 0.1 || *speedValue > 5.0) return fail("'speed' must be between 0.1 and 5.");
        auto* playLayer = PlayLayer::get();
        if (!playLayer) return fail("No level is being played.");
        playLayer->updateTimeMod(static_cast<float>(*speedValue), true, true);
        auto result = success(action);
        result["speed"] = *speedValue;
        return result;
    }

    if (action == "timewarp") {
        auto secondsValue = getNumber(request, "seconds");
        if (!secondsValue || *secondsValue < -10.0 || *secondsValue > 10.0) return fail("'seconds' must be between -10 and 10.");
        auto* playLayer = PlayLayer::get();
        if (!playLayer) return fail("No level is being played.");
        playLayer->applyTimeWarp(static_cast<float>(*secondsValue));
        auto result = success(action);
        result["seconds"] = *secondsValue;
        return result;
    }

    if (action == "teleport") {
        auto xValue = getNumber(request, "x");
        auto yValue = getNumber(request, "y");
        if (!xValue || !yValue) return fail("'x' and 'y' are required for teleport.");
        if (!std::isfinite(*xValue) || !std::isfinite(*yValue) || std::fabs(*xValue) > 1000000.0 || std::fabs(*yValue) > 1000000.0) {
            return fail("'x' and 'y' must be finite numbers between -1000000 and 1000000.");
        }
        int player = getInt(request, "player").value_or(1);
        if (player != 1 && player != 2) return fail("'player' must be 1 or 2.");
        auto* playLayer = PlayLayer::get();
        if (!playLayer) return fail("No level is being played.");
        auto* target = player == 2 ? playLayer->m_player2 : playLayer->m_player1;
        if (!target) return fail("Player 2 is not active. Use player 1 or enable two-player mode.");
        target->setPosition(cocos2d::CCPoint{static_cast<float>(*xValue), static_cast<float>(*yValue)});
        auto position = target->getPosition();
        auto result = success(action);
        result["x"] = position.x;
        result["y"] = position.y;
        result["player"] = player;
        return result;
    }

    if (action == "flip_gravity") {
        int player = getInt(request, "player").value_or(1);
        if (player != 1 && player != 2) return fail("'player' must be 1 or 2.");
        auto* playLayer = PlayLayer::get();
        if (!playLayer) return fail("No level is being played.");
        auto* target = player == 2 ? playLayer->m_player2 : playLayer->m_player1;
        if (!target) return fail("Player 2 is not active. Use player 1 or enable two-player mode.");
        bool upsideDown = getBool(request, "upside_down").value_or(!target->m_isUpsideDown);
        if (target->m_isUpsideDown != upsideDown) target->flipGravity(upsideDown, false);
        auto result = success(action);
        result["upside_down"] = target->m_isUpsideDown;
        result["player"] = player;
        return result;
    }

    if (action == "complete") {
        auto* playLayer = PlayLayer::get();
        if (!playLayer) return fail("No level is being played.");
        playLayer->levelComplete();
        return success(action);
    }

    if (action == "load_level") {
        auto idValue = getInt(request, "level_id");
        if (!idValue || *idValue < 1 || *idValue > 200000000) return fail("'level_id' must be a positive integer.");
        int id = *idValue;
        if (auto* level = findLevel(id); level && !level->m_levelString.empty()) {
            auto* scene = PlayLayer::scene(level, false);
            if (!scene) return fail("The game could not create a play scene for level " + std::to_string(id) + ".");
            cocos2d::CCDirector::sharedDirector()->replaceScene(scene);
            auto result = success(action);
            result["status"] = "playing";
            result["level"] = levelJson(level);
            return result;
        }
        if (g_pendingLevelId.load() != 0 && nowSeconds() - g_pendingSince.load() < 30.0) {
            return fail("A level download is already in progress for level " + std::to_string(g_pendingLevelId.load()) + ". Try again shortly.");
        }
        auto* manager = GameLevelManager::get();
        if (!manager) return fail("The game's level manager is not ready.");
        g_pendingLevelId = id;
        g_pendingSince = nowSeconds();
        if (manager->m_levelDownloadDelegate != &g_downloadBridge) {
            g_downloadBridge.previous = manager->m_levelDownloadDelegate;
            manager->m_levelDownloadDelegate = &g_downloadBridge;
        }
        manager->downloadLevel(id, false, 0);
        auto result = success(action);
        result["status"] = "downloading";
        result["level_id"] = id;
        return result;
    }

    if (action == "level_info") {
        auto idValue = getInt(request, "level_id");
        if (!idValue || *idValue < 1 || *idValue > 200000000) return fail("'level_id' must be a positive integer.");
        auto* level = findLevel(*idValue);
        if (!level) return fail("Level " + std::to_string(*idValue) + " was not found in the local game cache.");
        auto* scene = LevelInfoLayer::scene(level, false);
        if (!scene) return fail("The game could not open the level info page.");
        cocos2d::CCDirector::sharedDirector()->replaceScene(scene);
        auto result = success(action);
        result["level"] = levelJson(level);
        return result;
    }

    if (action == "open_editor") {
        bool newLevel = getBool(request, "new_level").value_or(false);
        auto idValue = getInt(request, "level_id");
        if (newLevel && idValue) return fail("Use either level_id or new_level, not both.");
        GJGameLevel* level = nullptr;
        if (newLevel) {
            auto* manager = GameLevelManager::get();
            if (!manager) return fail("The game's level manager is not ready.");
            level = manager->createNewLevel();
            if (!level) return fail("The game could not create a new level.");
        } else if (idValue) {
            if (*idValue < 1 || *idValue > 200000000) return fail("'level_id' must be a positive integer.");
            level = findLevel(*idValue);
            if (!level) return fail("Level " + std::to_string(*idValue) + " was not found in the local game cache. Load it once or check the ID.");
            if (level->m_levelString.empty()) return fail("Level " + std::to_string(*idValue) + " is not fully cached. Load it once with load_level, then open the editor.");
        } else {
            auto* playLayer = PlayLayer::get();
            auto* editorLayer = LevelEditorLayer::get();
            if (playLayer && playLayer->m_level) level = playLayer->m_level;
            else if (editorLayer && editorLayer->m_level) level = editorLayer->m_level;
            if (!level) return fail("Provide level_id, set new_level=true, or load a level first.");
        }
        auto* scene = LevelEditorLayer::scene(level, false);
        if (!scene) return fail("The game could not open the editor for that level.");
        cocos2d::CCDirector::sharedDirector()->replaceScene(scene);
        auto result = success(action);
        result["new_level"] = newLevel;
        result["level"] = levelJson(level);
        return result;
    }

    if (action == "playtest" || action == "stop_playtest" || action == "undo" || action == "redo" || action == "save_level") {
        auto* editorLayer = LevelEditorLayer::get();
        if (!editorLayer) return fail("No level editor is open. Use open_editor first.");
        auto result = success(action);
        if (action == "playtest") {
            if (PlayLayer::get()) return fail("A playtest is already running.");
            editorLayer->onPlaytest();
            result["playtest"] = true;
        } else if (action == "stop_playtest") {
            if (!PlayLayer::get()) return fail("No playtest is running.");
            editorLayer->onStopPlaytest();
            result["playtest"] = false;
        } else if (action == "undo") {
            editorLayer->undoLastAction();
            result["undo_objects"] = editorLayer->m_undoObjects ? static_cast<int>(editorLayer->m_undoObjects->count()) : 0;
        } else if (action == "redo") {
            editorLayer->redoLastAction();
            result["redo_objects"] = editorLayer->m_redoObjects ? static_cast<int>(editorLayer->m_redoObjects->count()) : 0;
        } else {
            result["saved"] = editorLayer->saveLevel();
        }
        return result;
    }

    if (action == "open_scene") {
        auto sceneValue = getString(request, "scene");
        if (!sceneValue) return fail("'scene' is required for open_scene.");
        std::string sceneName = toLower(*sceneValue);
        cocos2d::CCScene* scene = nullptr;
        if (sceneName == "menu") scene = MenuLayer::scene(false);
        else if (sceneName == "creator") scene = CreatorLayer::scene();
        else if (sceneName == "levels") scene = LevelSelectLayer::scene(0);
        else if (sceneName == "search") scene = LevelSearchLayer::scene(0);
        else if (sceneName == "garage") scene = GJGarageLayer::scene();
        else if (sceneName == "gauntlets") scene = GauntletSelectLayer::scene(0);
        else if (sceneName == "map") scene = MapSelectLayer::scene();
        else return fail("Unknown scene '" + *sceneValue + "'. Use menu, creator, levels, search, garage, gauntlets, or map.");
        if (!scene) return fail("The game could not create that scene.");
        cocos2d::CCDirector::sharedDirector()->replaceScene(scene);
        auto result = success(action);
        result["scene"] = sceneName;
        return result;
    }

    if (action == "back") {
        auto* manager = GameManager::sharedState();
        if (manager && manager->m_menuLayer) return fail("Already on the main menu. Use open_scene to go elsewhere.");
        auto* director = cocos2d::CCDirector::sharedDirector();
        if (!director) return fail("The game director is not ready.");
        director->popScene();
        return success(action);
    }

    if (action == "key") {
        auto keyValue = getString(request, "key");
        if (!keyValue) return fail("'key' is required for key.");
        auto keyCode = keyFromName(*keyValue);
        if (!keyCode) {
            return fail("Unknown key name '" + *keyValue + "'. Use a letter, digit, space, enter, escape, tab, backspace, arrows, home, end, pageup, pagedown, insert, delete, or f1-f24.");
        }
        std::string mode = toLower(getString(request, "key_mode").value_or("tap"));
        if (mode != "tap" && mode != "down" && mode != "up") return fail("'key_mode' must be tap, down, or up.");
        auto* dispatcher = cocos2d::CCKeyboardDispatcher::get();
        if (!dispatcher) return fail("The game's keyboard dispatcher is not ready.");
        double timestamp = nowSeconds();
        bool handledDown = true;
        bool handledUp = true;
        if (mode == "down" || mode == "tap") handledDown = dispatcher->dispatchKeyboardMSG(*keyCode, true, false, timestamp);
        if (mode == "up" || mode == "tap") handledUp = dispatcher->dispatchKeyboardMSG(*keyCode, false, false, timestamp);
        auto result = success(action);
        result["key"] = *keyValue;
        result["key_mode"] = mode;
        result["handled"] = mode == "down" ? handledDown : mode == "up" ? handledUp : (handledDown || handledUp);
        return result;
    }

    if (action == "text") {
        auto textValue = getString(request, "text");
        if (!textValue || textValue->empty()) return fail("'text' must be a non-empty string.");
        if (textValue->size() > 256) return fail("'text' must be 256 characters or fewer.");
        auto* dispatcher = cocos2d::CCKeyboardDispatcher::get();
        if (!dispatcher) return fail("The game's keyboard dispatcher is not ready.");
        int typed = 0;
        int skipped = 0;
        for (char c : *textValue) {
            auto chord = charToChord(c);
            if (!chord) {
                ++skipped;
                continue;
            }
            dispatcher->updateModifierKeys(chord->shift, false, false, false);
            double timestamp = nowSeconds();
            dispatcher->dispatchKeyboardMSG(chord->key, true, false, timestamp);
            dispatcher->dispatchKeyboardMSG(chord->key, false, false, timestamp);
            dispatcher->updateModifierKeys(false, false, false, false);
            ++typed;
        }
        auto result = success(action);
        result["typed"] = typed;
        result["skipped"] = skipped;
        return result;
    }

    if (action == "click" || action == "mouse_down" || action == "mouse_move" || action == "mouse_up") {
        auto xValue = getNumber(request, "screen_x");
        auto yValue = getNumber(request, "screen_y");
        if (!xValue || !yValue) return fail("'screen_x' and 'screen_y' are required for " + action + ". Use values from 0 to 1.");
        if (!std::isfinite(*xValue) || !std::isfinite(*yValue) || *xValue < 0.0 || *xValue > 1.0 || *yValue < 0.0 || *yValue > 1.0) {
            return fail("'screen_x' and 'screen_y' must be between 0 and 1.");
        }
        float nx = static_cast<float>(*xValue);
        float ny = static_cast<float>(*yValue);
        if (action == "click") {
            int duration = std::clamp(getInt(request, "duration_ms").value_or(30), 10, 2000);
            int touchId = nextTouchId();
            if (!mouseEvent(touchId, nx, ny, 0, nowSeconds())) return fail("The game view is not ready for mouse input.");
            scheduleMouseEvent(touchId, nx, ny, 2, duration);
            auto result = success(action);
            result["screen_x"] = *xValue;
            result["screen_y"] = *yValue;
            result["duration_ms"] = duration;
            return result;
        }
        int phase = action == "mouse_down" ? 0 : action == "mouse_move" ? 1 : 2;
        if (!mouseEvent(MOUSE_TOUCH_ID, nx, ny, phase, nowSeconds())) return fail("The game view is not ready for mouse input.");
        auto result = success(action);
        result["screen_x"] = *xValue;
        result["screen_y"] = *yValue;
        return result;
    }

    return fail("Unknown action '" + action + "'.");
}

bool sendAll(int fd, std::string const& data) {
    size_t sent = 0;
    while (sent < data.size()) {
        ssize_t written = ::send(fd, data.data() + sent, data.size() - sent, 0);
        if (written <= 0) return false;
        sent += static_cast<size_t>(written);
    }
    return true;
}

void respond(int fd, int status, std::string const& body) {
    char const* reason = "Error";
    switch (status) {
        case 200: reason = "OK"; break;
        case 400: reason = "Bad Request"; break;
        case 403: reason = "Forbidden"; break;
        case 404: reason = "Not Found"; break;
        case 405: reason = "Method Not Allowed"; break;
        case 413: reason = "Payload Too Large"; break;
        case 415: reason = "Unsupported Media Type"; break;
        case 504: reason = "Gateway Timeout"; break;
        default: break;
    }
    std::string response = "HTTP/1.1 " + std::to_string(status) + " " + reason + "\r\n";
    response += "Content-Type: application/json; charset=utf-8\r\n";
    response += "Content-Length: " + std::to_string(body.size()) + "\r\n";
    response += "Cache-Control: no-store\r\n";
    response += "X-Content-Type-Options: nosniff\r\n";
    response += "Connection: close\r\n\r\n";
    response += body;
    sendAll(fd, response);
}

bool readRequest(int fd, std::string& method, std::string& path, std::unordered_map<std::string, std::string>& headers, std::string& body) {
    std::string raw;
    raw.reserve(4096);
    char buffer[4096];
    size_t headerEnd = std::string::npos;
    while (headerEnd == std::string::npos) {
        ssize_t received = ::recv(fd, buffer, sizeof(buffer), 0);
        if (received <= 0) return false;
        raw.append(buffer, static_cast<size_t>(received));
        if (raw.size() > 128 * 1024) return false;
        headerEnd = raw.find("\r\n\r\n");
    }
    std::string headerBlock = raw.substr(0, headerEnd);
    std::string rest = raw.substr(headerEnd + 4);
    size_t lineEnd = headerBlock.find("\r\n");
    std::string requestLine = headerBlock.substr(0, lineEnd);
    std::istringstream stream(requestLine);
    std::string version;
    if (!(stream >> method >> path >> version)) return false;
    size_t position = lineEnd == std::string::npos ? headerBlock.size() : lineEnd + 2;
    while (position < headerBlock.size()) {
        size_t end = headerBlock.find("\r\n", position);
        if (end == std::string::npos) end = headerBlock.size();
        std::string line = headerBlock.substr(position, end - position);
        size_t colon = line.find(':');
        if (colon != std::string::npos) {
            std::string name = toLower(line.substr(0, colon));
            std::string value = trim(line.substr(colon + 1));
            headers[name] = value;
        }
        position = end + 2;
    }
    size_t contentLength = 0;
    auto lengthEntry = headers.find("content-length");
    if (lengthEntry != headers.end()) {
        try {
            contentLength = static_cast<size_t>(std::stoull(lengthEntry->second));
        } catch (...) {
            return false;
        }
    }
    if (contentLength > static_cast<size_t>(MAX_BODY_BYTES)) return false;
    body = rest.substr(0, contentLength);
    while (body.size() < contentLength) {
        ssize_t received = ::recv(fd, buffer, sizeof(buffer), 0);
        if (received <= 0) return false;
        size_t needed = contentLength - body.size();
        size_t take = std::min(needed, static_cast<size_t>(received));
        body.append(buffer, take);
        if (take < static_cast<size_t>(received)) break;
    }
    return body.size() == contentLength;
}

struct MainThreadTask {
    std::future<std::string> future;
    std::shared_ptr<std::atomic<bool>> abandoned;
};

MainThreadTask runOnMainThread(std::function<matjson::Value()> work) {
    auto promise = std::make_shared<std::promise<std::string>>();
    auto future = promise->get_future();
    auto abandoned = std::make_shared<std::atomic<bool>>(false);
    geode::queueInMainThread([promise, abandoned, work = std::move(work)]() mutable {
        if (abandoned->load()) {
            promise->set_value(fail("The command was cancelled after timing out.").dump(matjson::NO_INDENTATION));
            return;
        }
        try {
            promise->set_value(work().dump(matjson::NO_INDENTATION));
        } catch (std::exception const& error) {
            promise->set_value(fail(std::string("The game command failed: ") + error.what()).dump(matjson::NO_INDENTATION));
        } catch (...) {
            promise->set_value(fail("The game command failed.").dump(matjson::NO_INDENTATION));
        }
    });
    return MainThreadTask{std::move(future), abandoned};
}

void handleClient(int fd) {
    int yes = 1;
#ifdef SO_NOSIGPIPE
    setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &yes, sizeof(yes));
#endif
    timeval timeout{5, 0};
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &timeout, sizeof(timeout));
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &timeout, sizeof(timeout));
    std::string method;
    std::string path;
    std::string body;
    std::unordered_map<std::string, std::string> headers;
    if (!readRequest(fd, method, path, headers, body)) {
        respond(fd, 400, fail("Malformed HTTP request.").dump(matjson::NO_INDENTATION));
        return;
    }
    auto query = path.find('?');
    if (query != std::string::npos) path.resize(query);
    auto hostEntry = headers.find("host");
    std::string host = hostEntry == headers.end() ? "" : toLower(hostEntry->second);
    std::string portText = std::to_string(g_port);
    bool validHost = host == "127.0.0.1:" + portText || host == "localhost:" + portText || host == "127.0.0.1" || host == "localhost";
    if (!validHost) {
        respond(fd, 403, fail("Host header must be a loopback address.").dump(matjson::NO_INDENTATION));
        return;
    }
    if (headers.find("origin") != headers.end()) {
        respond(fd, 403, fail("Requests with an Origin header are not allowed.").dump(matjson::NO_INDENTATION));
        return;
    }
    if (method == "GET" && path == "/") {
        auto info = matjson::makeObject({
            {"ok", true},
            {"name", "gd-mcp-control"},
            {"version", "1.0.0"},
            {"status", "GET /status"},
            {"command", "POST /command with a JSON object that has an action field."}
        });
        respond(fd, 200, info.dump(matjson::NO_INDENTATION));
        return;
    }
    if (method == "GET" && path == "/status") {
        auto task = runOnMainThread([]() { return buildState(); });
        if (task.future.wait_for(std::chrono::seconds(MAIN_THREAD_TIMEOUT_SECONDS)) != std::future_status::ready) {
            task.abandoned->store(true);
            respond(fd, 504, fail("The game did not respond within 5 seconds. Make sure Geometry Dash is running and not frozen.").dump(matjson::NO_INDENTATION));
            return;
        }
        respond(fd, 200, task.future.get());
        return;
    }
    if (method == "POST" && (path == "/command" || path == "/")) {
        auto contentTypeEntry = headers.find("content-type");
        std::string contentType = contentTypeEntry == headers.end() ? "" : toLower(contentTypeEntry->second);
        if (contentType.rfind("application/json", 0) != 0) {
            respond(fd, 415, fail("Content-Type must be application/json.").dump(matjson::NO_INDENTATION));
            return;
        }
        if (body.empty()) {
            respond(fd, 400, fail("Request body is empty.").dump(matjson::NO_INDENTATION));
            return;
        }
        auto parsed = matjson::parse(body);
        if (parsed.isErr()) {
            respond(fd, 400, fail("Request body is not valid JSON.").dump(matjson::NO_INDENTATION));
            return;
        }
        auto request = std::move(parsed).unwrap();
        if (!request.isObject()) {
            respond(fd, 400, fail("Request body must be a JSON object.").dump(matjson::NO_INDENTATION));
            return;
        }
        auto task = runOnMainThread([request = std::move(request)]() mutable { return executeCommand(request); });
        if (task.future.wait_for(std::chrono::seconds(MAIN_THREAD_TIMEOUT_SECONDS)) != std::future_status::ready) {
            task.abandoned->store(true);
            respond(fd, 504, fail("The game did not respond within 5 seconds. Make sure Geometry Dash is running and not frozen.").dump(matjson::NO_INDENTATION));
            return;
        }
        respond(fd, 200, task.future.get());
        return;
    }
    if (method != "GET" && method != "POST") {
        respond(fd, 405, fail("Method not allowed.").dump(matjson::NO_INDENTATION));
        return;
    }
    respond(fd, 404, fail("Not found.").dump(matjson::NO_INDENTATION));
}

void startServer() {
    if (char const* envPort = std::getenv("GD_MCP_PORT")) {
        try {
            int parsed = std::stoi(envPort);
            if (parsed >= 1024 && parsed <= 65535) {
                g_port = parsed;
            } else {
                geode::log::warn("GD MCP Control: ignoring GD_MCP_PORT outside 1024-65535");
            }
        } catch (...) {
            geode::log::warn("GD MCP Control: ignoring invalid GD_MCP_PORT");
        }
    }
    int serverFd = ::socket(AF_INET, SOCK_STREAM, 0);
    if (serverFd < 0) {
        geode::log::error("GD MCP Control: socket failed: {}", std::strerror(errno));
        return;
    }
    int yes = 1;
    setsockopt(serverFd, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));
#ifdef SO_NOSIGPIPE
    setsockopt(serverFd, SOL_SOCKET, SO_NOSIGPIPE, &yes, sizeof(yes));
#endif
    sockaddr_in address{};
    address.sin_family = AF_INET;
    address.sin_port = htons(static_cast<uint16_t>(g_port));
    address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    if (::bind(serverFd, reinterpret_cast<sockaddr*>(&address), sizeof(address)) != 0) {
        geode::log::error("GD MCP Control: bind 127.0.0.1:{} failed: {}", g_port, std::strerror(errno));
        ::close(serverFd);
        return;
    }
    if (::listen(serverFd, 8) != 0) {
        geode::log::error("GD MCP Control: listen failed: {}", std::strerror(errno));
        ::close(serverFd);
        return;
    }
    g_serverFd = serverFd;
    g_running = true;
    std::thread([serverFd]() {
        while (g_running.load()) {
            fd_set readSet;
            FD_ZERO(&readSet);
            FD_SET(serverFd, &readSet);
            timeval wait{0, 500000};
            int ready = ::select(serverFd + 1, &readSet, nullptr, nullptr, &wait);
            if (ready <= 0) continue;
            sockaddr_in client{};
            socklen_t clientLength = sizeof(client);
            int clientFd = ::accept(serverFd, reinterpret_cast<sockaddr*>(&client), &clientLength);
            if (clientFd < 0) continue;
            handleClient(clientFd);
            ::close(clientFd);
        }
    }).detach();
    geode::log::info("GD MCP Control bridge listening on http://127.0.0.1:{}", g_port);
}

}

$on_mod(Loaded) {
    startServer();
}
