'use strict';

const path = require('node:path');
const { fileURLToPath } = require('node:url');

const LOCAL_DEV_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function isAllowedAppNavigation(candidateUrl, {
  devServerUrl = '',
  appFilePath = '',
} = {}) {
  try {
    const candidate = new URL(String(candidateUrl || ''));
    if (devServerUrl) {
      const devServer = new URL(devServerUrl);
      if (!['http:', 'https:'].includes(devServer.protocol)
        || !LOCAL_DEV_HOSTS.has(devServer.hostname)) return false;
      return candidate.origin === devServer.origin;
    }
    if (candidate.protocol !== 'file:' || !appFilePath) return false;
    const candidatePath = path.resolve(fileURLToPath(candidate));
    const expectedPath = path.resolve(appFilePath);
    return process.platform === 'win32'
      ? candidatePath.toLowerCase() === expectedPath.toLowerCase()
      : candidatePath === expectedPath;
  } catch {
    return false;
  }
}

module.exports = { isAllowedAppNavigation };
