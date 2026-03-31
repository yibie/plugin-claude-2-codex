import { MigrationReport, PluginIR, ConversionPlan, GeneratedFile, CapabilityFinding } from "./types";

function flattenFindings(plan: ConversionPlan): CapabilityFinding[] {
  return [...plan.supported, ...plan.partial, ...plan.unsupported];
}

export function buildMigrationReport(
  ir: PluginIR,
  plan: ConversionPlan,
  generatedFiles: GeneratedFile[],
): MigrationReport {
  const detectedCapabilities = flattenFindings(plan);

  return {
    sourcePath: ir.sourcePath,
    sourceName: ir.sourceName,
    detectedCapabilities,
    generatedFiles,
    warnings: ir.warnings,
    unsupported: plan.unsupported,
    manualActions: plan.manualActions,
    summary: {
      supportedCount: plan.supported.length,
      partialCount: plan.partial.length,
      unsupportedCount: plan.unsupported.length,
    },
  };
}

export function renderReportMarkdown(report: MigrationReport): string {
  const lines: string[] = [];

  lines.push(`# Migration Report: ${report.sourceName}`);
  lines.push("");
  lines.push(`- Source: \`${report.sourcePath}\``);
  lines.push(`- Supported: ${report.summary.supportedCount}`);
  lines.push(`- Partial: ${report.summary.partialCount}`);
  lines.push(`- Unsupported: ${report.summary.unsupportedCount}`);
  lines.push("");

  lines.push("## Capabilities");
  lines.push("");
  for (const finding of report.detectedCapabilities) {
    lines.push(`### ${finding.capability} (${finding.status})`);
    lines.push("");
    lines.push(finding.summary);
    lines.push("");

    if (finding.entries && finding.entries.length > 0) {
      lines.push("Entries:");
      for (const entry of finding.entries) {
        lines.push(`- \`${entry}\``);
      }
      lines.push("");
    }

    if (finding.details && finding.details.length > 0) {
      lines.push("Details:");
      for (const detail of finding.details) {
        lines.push(`- ${detail}`);
      }
      lines.push("");
    }
  }

  lines.push("## Generated Files");
  lines.push("");
  if (report.generatedFiles.length === 0) {
    lines.push("- None");
  } else {
    for (const file of report.generatedFiles) {
      lines.push(`- \`${file.path}\`: ${file.reason}`);
    }
  }
  lines.push("");

  lines.push("## Manual Actions");
  lines.push("");
  if (report.manualActions.length === 0) {
    lines.push("- None");
  } else {
    for (const action of report.manualActions) {
      lines.push(`- ${action}`);
    }
  }
  lines.push("");

  lines.push("## Warnings");
  lines.push("");
  if (report.warnings.length === 0) {
    lines.push("- None");
  } else {
    for (const warning of report.warnings) {
      lines.push(`- ${warning}`);
    }
  }
  lines.push("");

  return lines.join("\n");
}
