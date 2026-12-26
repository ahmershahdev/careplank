const root = document.documentElement;
for (const form of document.querySelectorAll(".attachment-upload")) {
  const input = form.querySelector("input[type=file]"),
    button = form.querySelector("button"),
    status = form.querySelector(".attachment-status");
  let requestId;
  input.addEventListener("change", () => {
    requestId = crypto.randomUUID();
    status.textContent = "";
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024 || !file.size) {
      status.textContent = "Choose a file between 1 byte and 2 MB.";
      return;
    }
    requestId ??= crypto.randomUUID();
    button.disabled = true;
    status.textContent = "Uploading to quarantine and scanning…";
    const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    const types = {
      ".pdf": "application/pdf",
      ".png": "image/png",
      ".jpeg": "image/jpeg",
      ".jpg": "image/jpeg",
      ".txt": "text/plain",
    };
    try {
      const response = await fetch("/action/attachment-upload", {
        method: "POST",
        headers: {
          "Content-Type": types[extension] ?? "application/octet-stream",
          "X-CSRF-Token": form.dataset.csrf,
          "X-Attachment-Kind": form.dataset.kind,
          "X-Attachment-Target": form.dataset.target,
          "X-Attachment-Name": encodeURIComponent(file.name),
          "X-Request-Id": requestId,
        },
        body: file,
      });
      if (!response.ok)
        throw new Error(
          `Upload failed (${response.status}). Check the file type, size and access.`,
        );
      const result = await response.json();
      status.textContent =
        result.status === "Clean"
          ? "File scanned successfully."
          : result.status === "Rejected"
            ? "File rejected by the scanner."
            : "File remains quarantined until scanning is available.";
      // Re-render server-authorized attachment metadata after the mutation.
      window.location.reload();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}
for (const button of document.querySelectorAll(".attachment-retry"))
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      const response = await fetch("/action/attachment-retry", {
        method: "POST",
        headers: {
          "X-CSRF-Token": button.dataset.csrf,
          "X-Attachment-Id": button.dataset.id,
        },
      });
      if (response.ok) window.location.reload();
      else button.textContent = "Retry failed. Try again.";
    } catch {
      button.textContent = "Scanner unavailable.";
    } finally {
      button.disabled = false;
    }
  });
const password = document.querySelector("#account-password");
const passwordToggle = document.querySelector(".password-toggle");
passwordToggle?.addEventListener("click", () => {
  const reveal = password.type === "password";
  password.type = reveal ? "text" : "password";
  passwordToggle.setAttribute(
    "aria-label",
    reveal ? "Hide password" : "Show password",
  );
  passwordToggle.setAttribute("aria-pressed", String(reveal));
  passwordToggle.querySelector(".eye-open").hidden = reveal;
  passwordToggle.querySelector(".eye-closed").hidden = !reveal;
});
const strength = document.querySelector(".password-strength");
password?.addEventListener("input", () => {
  const value = password.value;
  // Length and variety provide a local usability hint, not a password breach check.
  let score = 0;
  if (value.length) score = 1;
  if (value.length >= 10) score = 2;
  if (value.length >= 14) score = 3;
  if (
    value.length >= 18 &&
    /[a-z]/.test(value) &&
    /[A-Z]/.test(value) &&
    /\d|[^\w\s]/.test(value)
  )
    score = 4;
  if (/^(.)\1+$/.test(value) || /^(password|123456|qwerty)/i.test(value))
    score = Math.min(score, 1);
  strength.dataset.strength = String(score);
  strength.querySelector("#strength-label").textContent = [
    "Password strength",
    "Weak",
    "Fair",
    "Good",
    "Strong",
  ][score];
});
const captchaArea = document.querySelector(".captcha-area");
if (captchaArea) {
  const form = captchaArea.closest("form");
  const { captchaVersion, captchaSite } = captchaArea.dataset;
  const status = captchaArea.querySelector("#captcha-status");
  let widgetId,
    submitting = false,
    verified = false;
  function captchaReady() {
    return new Promise((resolve, reject) => {
      const deadline = Date.now() + 10000;
      const timeout = setTimeout(
        () => reject(new Error("Human verification could not load.")),
        10000,
      );
      const check = () => {
        if (window.grecaptcha?.ready) {
          window.grecaptcha.ready(() => {
            clearTimeout(timeout);
            resolve(window.grecaptcha);
          });
          return;
        }
        if (Date.now() >= deadline) {
          reject(new Error("Human verification could not load."));
          return;
        }
        setTimeout(check, 100);
      };
      check();
    });
  }
  const widgetReady = captchaReady()
    .then((api) => {
      const dark =
        root.dataset.theme === "dark" ||
        (root.dataset.theme === "system" &&
          matchMedia("(prefers-color-scheme:dark)").matches);
      widgetId = api.render("captcha-widget", {
        sitekey: captchaSite,
        theme: dark ? "dark" : "light",
        size:
          captchaVersion === "v3"
            ? "invisible"
            : captchaArea.clientWidth < 304
              ? "compact"
              : "normal",
        ...(captchaVersion === "v3" ? { badge: "inline" } : {}),
        callback: (token) => {
          form.elements.captcha_token.value = token;
          status.textContent = "Verification complete.";
        },
        "expired-callback": () => {
          form.elements.captcha_token.value = "";
          status.textContent = "Verification expired. Complete it again.";
        },
        "error-callback": () => {
          form.elements.captcha_token.value = "";
          status.textContent = "Verification could not load. Please retry.";
        },
      });
      return api;
    })
    .catch(() => {
      status.textContent =
        "Human verification could not load. Refresh and try again.";
    });
  form.addEventListener("submit", async (event) => {
    if (verified) return;
    event.preventDefault();
    if (submitting) return;
    const button = event.submitter ?? form.querySelector("button[type=submit]");
    submitting = true;
    button.disabled = true;
    try {
      const api = await widgetReady;
      if (!api || widgetId === undefined)
        throw new Error(
          "Human verification could not load. Refresh and try again.",
        );
      const response =
        captchaVersion === "v3"
          ? await api.execute(widgetId, { action: "login" })
          : api.getResponse(widgetId);
      if (!response)
        throw new Error("Complete human verification before continuing.");
      form.elements.captcha_token.value = response;
      verified = true;
      button.disabled = false;
      form.requestSubmit(button);
    } catch (error) {
      status.textContent =
        error.message || "Human verification failed. Please try again.";
      button.disabled = false;
      submitting = false;
    }
  });
}
const expiry = document.querySelector("[data-expiry-seconds]");
const resendButton = document.querySelector("[data-resend-seconds]");
if (expiry || resendButton) {
  const expiryAt =
    Date.now() + Number(expiry?.dataset.expirySeconds ?? 0) * 1000;
  const resendAt =
    Date.now() + Number(resendButton?.dataset.resendSeconds ?? 0) * 1000;
  const update = () => {
    if (expiry) {
      const seconds = Math.max(0, Math.ceil((expiryAt - Date.now()) / 1000));
      const counter = expiry.querySelector("strong");
      if (counter)
        counter.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
      if (!seconds) {
        expiry.textContent = "This code has expired. Return to sign in.";
        expiry.closest("form").querySelector("button[type=submit]").disabled =
          true;
      }
    }
    if (resendButton && !resendButton.hasAttribute("aria-busy")) {
      const seconds = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      resendButton.disabled = seconds > 0;
      resendButton.textContent = seconds
        ? `Resend code in ${seconds}s`
        : "Resend code";
    }
  };
  update();
  const timer = setInterval(update, 1000);
  window.addEventListener("pagehide", () => clearInterval(timer));
}
const recordImport = document.querySelector("#record-import");
recordImport?.addEventListener("change", async () => {
  const file = recordImport.files?.[0];
  const status = document.querySelector("#import-status");
  if (!file) return;
  try {
    if (!file.name.toLowerCase().endsWith(".txt") || file.size > 48000)
      throw new Error("Choose a UTF-8 text file up to 12,000 characters.");
    const content = new TextDecoder("utf-8", { fatal: true }).decode(
      await file.arrayBuffer(),
    );
    if (
      content.length > 12000 ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(content)
    )
      throw new Error(
        "The file contains unsupported text or exceeds the limit.",
      );
    const form = recordImport.closest("form");
    form.elements.content.value = content;
    if (!form.elements.title.value)
      form.elements.title.value = file.name.slice(0, -4).slice(0, 120);
    status.textContent = "Text imported. Review the document before saving.";
  } catch {
    status.textContent =
      "Import failed. Choose a valid UTF-8 .txt file up to 12,000 characters.";
  } finally {
    recordImport.value = "";
  }
});
const themeButton = document.querySelector("#theme-toggle");
const themes = ["system", "light", "dark"];
function applyTheme(theme) {
  root.dataset.theme = theme;
  if (themeButton) {
    themeButton.title = `Theme: ${theme}. Change theme`;
    themeButton.setAttribute("aria-label", themeButton.title);
  }
}
let theme = "system";
try {
  const stored = localStorage.getItem("careplank-theme");
  if (themes.includes(stored)) theme = stored;
} catch {}
applyTheme(theme);
themeButton?.addEventListener("click", () => {
  theme = themes[(themes.indexOf(theme) + 1) % themes.length];
  applyTheme(theme);
  try {
    localStorage.setItem("careplank-theme", theme);
  } catch {}
});
const menu = document.querySelector("#menu-toggle");
const sidebar = document.querySelector("#sidebar");
const mobile = window.matchMedia("(max-width: 800px)");
function toggleMenu(open) {
  if (sidebar) {
    sidebar.classList.toggle("open", open);
    sidebar.inert = mobile.matches && !open;
  }
  menu?.setAttribute("aria-expanded", String(open));
}
toggleMenu(false);
mobile.addEventListener("change", () => toggleMenu(false));
menu?.addEventListener("click", () => {
  const open = !sidebar.classList.contains("open");
  toggleMenu(open);
  if (open) sidebar.querySelector(".nav-item.active")?.focus();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && sidebar?.classList.contains("open")) {
    toggleMenu(false);
    menu?.focus();
  }
});
document.addEventListener("click", (event) => {
  if (
    sidebar?.classList.contains("open") &&
    !sidebar.contains(event.target) &&
    !menu.contains(event.target)
  )
    toggleMenu(false);
});
for (const form of document.querySelectorAll("form.confirm-form"))
  form.addEventListener("submit", (event) => {
    if (!window.confirm("Confirm this change?")) event.preventDefault();
  });
for (const form of document.querySelectorAll("form[method=post]"))
  form.addEventListener("submit", (event) => {
    if (event.defaultPrevented) return;
    const button = event.submitter;
    if (button) {
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
    }
  });
window.addEventListener("pageshow", (event) => {
  if (event.persisted) window.location.reload();
});
const stream = document.querySelector(".message-stream");
if (stream) stream.scrollTop = stream.scrollHeight;
const camera = document.querySelector("#camera-toggle");
const video = document.querySelector("#local-video");
const placeholder = document.querySelector("#video-placeholder");
const mediaStatus = document.querySelector("#media-status");
let media;
function stopCamera() {
  media?.getTracks().forEach((track) => track.stop());
  media = undefined;
  if (video) {
    video.srcObject = null;
    video.hidden = true;
  }
  if (placeholder) placeholder.hidden = false;
  if (camera) camera.textContent = "Enable camera";
}
camera?.addEventListener("click", async () => {
  if (media) {
    stopCamera();
    mediaStatus.textContent = "Camera preview stopped.";
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    mediaStatus.textContent =
      "Camera preview requires a secure browser context.";
    return;
  }
  camera.disabled = true;
  try {
    media = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: false,
    });
    video.srcObject = media;
    video.hidden = false;
    placeholder.hidden = true;
    camera.textContent = "Disable camera";
    mediaStatus.textContent = "Camera preview is local to this browser.";
  } catch {
    mediaStatus.textContent =
      "Camera unavailable. Check your browser permission or continue without a camera.";
  } finally {
    camera.disabled = false;
  }
});
window.addEventListener("pagehide", stopCamera);
const callRoom = document.querySelector("#call-room");
const connect = document.querySelector("#connect-call");
if (callRoom && connect) {
  const { id, role, csrf } = callRoom.dataset;
  const remoteVideo = document.querySelector("#remote-video");
  const remotePlaceholder = document.querySelector("#remote-placeholder");
  let peer,
    callMedia,
    generation,
    state,
    connecting = false,
    polling = false,
    refreshSequence = 0,
    pollTimer;
  const stateUrl = `/app/consultation/${encodeURIComponent(id)}/state`;
  function status(text) {
    mediaStatus.textContent = text;
  }
  function showReadiness(element, ready) {
    const badge = element.querySelector(".badge");
    badge.classList.toggle("green", ready);
    badge.replaceChildren(
      document.createElement("span"),
      document.createTextNode(ready ? "Ready" : "Waiting"),
    );
  }
  function disconnect() {
    peer?.close();
    peer = undefined;
    callMedia?.getTracks().forEach((track) => track.stop());
    callMedia = undefined;
    generation = undefined;
    remoteVideo.srcObject = null;
    remoteVideo.hidden = true;
    remotePlaceholder.hidden = false;
    stopCamera();
    camera.disabled = false;
  }
  async function refresh() {
    const sequence = ++refreshSequence;
    const response = await fetch(stateUrl, { cache: "no-store" });
    if (!response.ok) throw new Error("The consultation is unavailable.");
    const next = await response.json();
    if (sequence !== refreshSequence) return;
    state = next;
    showReadiness(document.querySelector("#patient-ready"), state.patientReady);
    showReadiness(
      document.querySelector("#clinician-ready"),
      state.clinicianReady,
    );
    if (state.ended) {
      disconnect();
      connect.disabled = true;
      camera.disabled = true;
      status("This consultation has ended.");
      clearInterval(pollTimer);
      return;
    }
    if (
      peer &&
      !connecting &&
      role === "patient" &&
      state.signal?.generation !== generation
    ) {
      disconnect();
      status("A new call is available. Connect again.");
    }
    if (
      peer &&
      !connecting &&
      role === "clinician" &&
      state.signal?.generation === generation &&
      state.signal.answer &&
      !peer.remoteDescription
    )
      await peer.setRemoteDescription({
        type: "answer",
        sdp: state.signal.answer,
      });
    connect.disabled =
      connecting ||
      !!peer ||
      !state.patientReady ||
      !state.clinicianReady ||
      (role === "patient" && !state.signal?.offer);
  }
  async function poll() {
    if (polling || connecting) return;
    polling = true;
    try {
      await refresh();
    } catch {
      if (peer) disconnect();
      connect.disabled = true;
      status("Unable to reach the waiting room. Reconnecting…");
    } finally {
      polling = false;
    }
  }
  async function waitForIce(connection) {
    if (connection.iceGatheringState === "complete") return;
    await new Promise((resolve) => {
      let timeout;
      const listener = () => {
        if (connection.iceGatheringState === "complete") {
          clearTimeout(timeout);
          connection.removeEventListener("icegatheringstatechange", listener);
          resolve();
        }
      };
      connection.addEventListener("icegatheringstatechange", listener);
      timeout = setTimeout(() => {
        connection.removeEventListener("icegatheringstatechange", listener);
        resolve();
      }, 5000);
    });
  }
  async function signal(kind, sdp) {
    const response = await fetch("/action/signal", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ csrf, id, kind, generation, sdp }),
    });
    if (!response.ok)
      throw new Error("The call could not be negotiated. Please reconnect.");
  }
  connect.addEventListener("click", async () => {
    if (connecting || peer) return;
    connecting = true;
    connect.disabled = true;
    stopCamera();
    camera.disabled = true;
    try {
      await refresh();
      if (!state.patientReady || !state.clinicianReady || state.ended)
        throw new Error("Both participants must confirm readiness.");
      if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
        throw new Error(
          "Calls require a secure browser with camera and microphone support.",
        );
      callMedia = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      video.srcObject = callMedia;
      video.hidden = false;
      placeholder.hidden = true;
      peer = new RTCPeerConnection({ iceServers: [] });
      const connection = peer;
      for (const track of callMedia.getTracks())
        peer.addTrack(track, callMedia);
      peer.ontrack = (event) => {
        if (peer !== connection) return;
        remoteVideo.srcObject = event.streams[0];
        remoteVideo.hidden = false;
        remotePlaceholder.hidden = true;
        remoteVideo
          .play()
          .catch(() => status("Tap the remote video to play sound."));
      };
      peer.onconnectionstatechange = () => {
        if (peer !== connection) return;
        if (connection.connectionState === "connected")
          status("Connected to the other participant.");
        else if (connection.connectionState === "failed") {
          disconnect();
          status("The connection failed. Try again on the same local network.");
        }
      };
      if (role === "clinician") {
        generation = crypto.randomUUID();
        await peer.setLocalDescription(await peer.createOffer());
        await waitForIce(peer);
        await signal("offer", peer.localDescription.sdp);
        status("Call started. Waiting for the patient to connect.");
      } else {
        if (!state.signal?.offer)
          throw new Error("Wait for the clinician to start the call.");
        generation = state.signal.generation;
        await peer.setRemoteDescription({
          type: "offer",
          sdp: state.signal.offer,
        });
        await peer.setLocalDescription(await peer.createAnswer());
        await waitForIce(peer);
        await signal("answer", peer.localDescription.sdp);
        status("Connecting to the clinician…");
      }
    } catch (error) {
      disconnect();
      status(
        error.name === "NotAllowedError"
          ? "Camera or microphone permission was denied. You can stay in the waiting room."
          : error.message,
      );
    } finally {
      connecting = false;
      await poll();
    }
  });
  remoteVideo.addEventListener("click", () =>
    remoteVideo.play().catch(() => {}),
  );
  connect.disabled = true;
  void poll();
  pollTimer = setInterval(poll, 3000);
  window.addEventListener("pagehide", () => {
    clearInterval(pollTimer);
    disconnect();
  });
}
if ("serviceWorker" in navigator && window.isSecureContext)
  navigator.serviceWorker.register("/sw.js").catch(() => {});

const tour = document.querySelector(".tour-menu");
if (tour) {
  const trigger = tour.querySelector("summary");
  document.addEventListener("click", (event) => {
    if (!trigger.contains(event.target)) tour.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && tour.open) {
      tour.open = false;
      trigger.focus();
    }
  });
  tour.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !tour.contains(event.relatedTarget))
      tour.open = false;
  });
  const revealGuide = () => {
    const section = document.getElementById(location.hash.slice(1));
    if (section?.matches(".guide details")) section.open = true;
  };
  window.addEventListener("hashchange", revealGuide);
  document.querySelectorAll('a[href^="#guide-"]').forEach((link) => {
    link.addEventListener("click", () => {
      document.getElementById(link.hash.slice(1)).open = true;
    });
  });
  revealGuide();
}

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const scene = document.querySelector(".diorama");
if (scene) {
  scene.addEventListener("pointermove", (event) => {
    if (reducedMotion.matches || event.pointerType !== "mouse") return;
    const box = scene.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    scene.style.setProperty("--turn", `${x * 11}deg`);
    scene.style.setProperty("--tilt", `${-y * 9}deg`);
  });
  scene.addEventListener("pointerleave", () => {
    scene.style.removeProperty("--turn");
    scene.style.removeProperty("--tilt");
  });
}

const backTop = document.querySelector(".back-top");
if (backTop) {
  let frame;
  function updateVisibility() {
    backTop.hidden = !frame && window.scrollY < 160;
  }
  function finishScroll(returnFocus = false) {
    cancelAnimationFrame(frame);
    frame = undefined;
    backTop.classList.remove("dispensing");
    backTop.style.removeProperty("--remaining");
    if (returnFocus && window.scrollY <= 1)
      document.querySelector(".skip")?.focus({ preventScroll: true });
    updateVisibility();
  }
  function interrupt() {
    if (frame) finishScroll();
  }
  window.addEventListener("scroll", updateVisibility, { passive: true });
  window.addEventListener("wheel", interrupt, { passive: true });
  window.addEventListener("touchstart", interrupt, { passive: true });
  window.addEventListener("keydown", interrupt);
  updateVisibility();
  backTop.addEventListener("click", (event) => {
    if (frame) return;
    const offset = window.scrollY;
    const start = performance.now();
    const duration = Math.min(1500, 650 + offset * 0.4);
    backTop.classList.add("dispensing");
    function step(now) {
      const progress = reducedMotion.matches
        ? 1
        : Math.min(1, Math.max(0, now - start) / duration);
      const remaining = (1 - progress) ** 2;
      backTop.style.setProperty("--remaining", remaining);
      window.scrollTo({ top: offset * remaining, behavior: "instant" });
      if (window.scrollY > 0 && progress < 1)
        frame = requestAnimationFrame(step);
      else finishScroll(event.detail === 0);
    }
    frame = requestAnimationFrame(step);
  });
}
