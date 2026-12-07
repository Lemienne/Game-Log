const env = require("../config/env");
const User = require("../models/User");
const steamOpenId = require("../services/steamOpenId");
const steamClient = require("../services/steamClient");
const steamSync = require("../services/steamSync");

const LINK_SUCCESS_MESSAGE = "Steam 계정을 연결했습니다.";
const LINK_FAILED_MESSAGE = "Steam 연결에 실패했습니다. 다시 시도해 주세요.";
const LINK_CANCELLED_MESSAGE = "Steam 연결을 취소했습니다.";
const ALREADY_LINKED_MESSAGE = "이미 다른 계정에 연결된 Steam 계정입니다.";
const UNLINK_MESSAGE = "Steam 연결을 해제했습니다. 가져온 게임과 기록은 그대로 남아 있습니다.";
const NOT_LINKED_MESSAGE = "Steam 계정을 먼저 연결해 주세요.";

const SYNC_STATUS_MESSAGES = {
  private_or_empty:
    "Steam에서 보유 게임을 받지 못했습니다. 보유 게임이 있다면 Steam 프로필의 \"게임 세부 정보\"를 공개로 바꾼 뒤 다시 동기화해 주세요.",
  error: "동기화하지 못했습니다. Steam 또는 게임 정보 서버에 문제가 있을 수 있습니다. 잠시 후 다시 시도해 주세요.",
  already_running: "이미 동기화가 진행 중입니다. 잠시 후 다시 확인해 주세요.",
};

function redirectToAccount(req, res, message) {
  req.session.flash = message;
  res.redirect("/account");
}

// 같은 SteamID가 다른 GameLog 계정에 연결돼 있는지 확인한다
async function isSteamIdTaken(steamId, userId) {
  const otherUser = await User.findOne({ "steam.steamId": steamId, _id: { $ne: userId } });
  return otherUser !== null;
}

// 닉네임 조회가 실패해도 연결은 계속하므로 닉네임만 비운다
async function findPersonaName(steamId) {
  try {
    const summary = await steamClient.getPlayerSummary(steamId);
    return summary.personaName;
  } catch {
    return undefined;
  }
}

// 연결 정보를 저장한다. 동시에 다른 계정이 먼저 연결해 중복 키 오류가 나면 false
async function saveSteamLink(user, steamId, personaName) {
  user.steam = { steamId, personaName, linkedAt: new Date() };
  try {
    await user.save();
    return true;
  } catch (error) {
    if (error.code === 11000) {
      return false;
    }
    throw error;
  }
}

function link(req, res) {
  if (req.user.steam) {
    return res.redirect("/account");
  }
  res.redirect(steamOpenId.buildLoginUrl(env.baseUrl));
}

async function callback(req, res) {
  if (req.user.steam) {
    return res.redirect("/account");
  }
  if (steamOpenId.isCancelled(req.query)) {
    return redirectToAccount(req, res, LINK_CANCELLED_MESSAGE);
  }

  const steamId = await steamOpenId.verifyCallback(req.query, env.baseUrl);
  if (!steamId) {
    return redirectToAccount(req, res, LINK_FAILED_MESSAGE);
  }

  const isTaken = await isSteamIdTaken(steamId, req.user._id);
  if (isTaken) {
    return redirectToAccount(req, res, ALREADY_LINKED_MESSAGE);
  }

  const personaName = await findPersonaName(steamId);
  const isSaved = await saveSteamLink(req.user, steamId, personaName);
  if (!isSaved) {
    return redirectToAccount(req, res, ALREADY_LINKED_MESSAGE);
  }
  redirectToAccount(req, res, LINK_SUCCESS_MESSAGE);
}

// steam 필드만 지운다. 가져온 게임과 기록(UserGame 등)은 그대로 둔다
async function unlink(req, res) {
  const user = req.user;
  if (!user.steam) {
    return res.redirect("/account");
  }
  user.steam = undefined;
  await user.save();
  redirectToAccount(req, res, UNLINK_MESSAGE);
}

// 동기화 결과를 사용자에게 보여 줄 안내 문구로 바꾼다
function buildSyncMessage(result) {
  if (result.status === "ok") {
    return (
      "동기화했습니다. 새 게임 " + result.added + "개, 갱신 " + result.updated + "개, " +
      "매칭 실패 " + result.unmatched + "개."
    );
  }
  return SYNC_STATUS_MESSAGES[result.status];
}

// 폼으로 오면 계정 화면으로, 자동 동기화(fetch)로 오면 JSON으로 답한다
async function sync(req, res) {
  const wantsJson = req.accepts(["html", "json"]) === "json";
  if (!req.user.steam) {
    if (wantsJson) {
      return res.status(400).json({ message: NOT_LINKED_MESSAGE });
    }
    return redirectToAccount(req, res, NOT_LINKED_MESSAGE);
  }

  const result = await steamSync.syncUser(req.user._id);
  const message = buildSyncMessage(result);
  if (wantsJson) {
    return res.json({
      status: result.status,
      added: result.added,
      updated: result.updated,
      unmatched: result.unmatched,
      message,
    });
  }
  redirectToAccount(req, res, message);
}

module.exports = {
  link,
  callback,
  unlink,
  sync,
};
