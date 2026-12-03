#!/usr/bin/env node
/**
 * Status script
 * Returns current feature context from active-feature.json
 */

const { readState } = require('./utils/state')
const { findFeature } = require('./utils/discovery')
const { toBreadcrumb, getFeatureName, resolveSpecsRoot } = require('./utils/paths')

/**
 * Gets the current feature status
 * @param {object} [options] - Options
 * @param {string} [options.workspaceRoot] - Workspace root directory
 * @returns {{success: boolean, data?: object, error?: string, code?: string}}
 */
function getStatus (options = {}) {
  const workspaceRoot = options.workspaceRoot || process.cwd()

  // Read current state
  const stateResult = readState(workspaceRoot)
  if (!stateResult.success) {
    return stateResult
  }

  const { activeFeature, lastModified, specsRoot: savedSpecsRoot } = stateResult.data

  // Resolve current specsRoot (fallback to saved value when repo is gone)
  const resolved = resolveSpecsRoot(workspaceRoot)
  const specsRoot = savedSpecsRoot || (resolved.ok ? resolved.relSpecsRoot : null)

  // No active feature
  if (!activeFeature) {
    return {
      success: true,
      data: {
        hasActiveFeature: false,
        activeFeature: null,
        name: null,
        breadcrumb: null,
        files: null,
        fullPath: null,
        specsRoot,
        lastModified: null
      }
    }
  }

  // Verify feature still exists
  const featureResult = findFeature(activeFeature, workspaceRoot)
  if (!featureResult.success) {
    // Feature was deleted or moved — state is stale.
    // staleCode === 'SPECS_REPO_MISSING' means callers must prompt the user to
    // clone/pull ccb-hu-tm-specs; other codes mean the feature folder was removed.
    return {
      success: true,
      data: {
        hasActiveFeature: false,
        activeFeature,
        stale: true,
        staleReason: featureResult.error,
        staleCode: featureResult.code,
        name: null,
        breadcrumb: null,
        files: null,
        fullPath: null,
        specsRoot,
        lastModified
      }
    }
  }

  return {
    success: true,
    data: {
      hasActiveFeature: true,
      activeFeature,
      name: getFeatureName(activeFeature),
      breadcrumb: toBreadcrumb(activeFeature),
      files: featureResult.data.files,
      fullPath: featureResult.data.fullPath,
      specsRoot,
      lastModified
    }
  }
}

// CLI execution
if (require.main === module) {
  const result = getStatus()
  console.log(JSON.stringify(result, null, 2))
  process.exit(result.success ? 0 : 1)
}

module.exports = { getStatus }
