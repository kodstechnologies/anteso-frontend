// RadioFluro.tsx
import React, { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Disclosure } from "@headlessui/react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import toast from "react-hot-toast";
import AuthorizedSignatorySelect from "../../AuthorizedSignatorySelect";
import * as XLSX from "xlsx";
import {
  getDetails,
  getTools,
  getAssignedToolsForEngineerByMachine,
  saveReportHeaderForRadiographyMobileHT,
  getReportHeaderForRadiographyMobileHT,
  proxyFile,
  getCongruenceByServiceIdForRadiographyMobileHT,
  getCentralBeamAlignmentByServiceIdForRadiographyMobileHT,
  getEffectiveFocalSpotByServiceIdForRadiographyMobileHT,
  getAccuracyOfIrradiationTimeByServiceIdForRadiographyMobileHT,
  getAccuracyOfOperatingPotentialByServiceIdForRadiographyMobileHT,
  getTotalFiltrationByServiceIdForRadiographyMobileHT,
  getLinearityOfMasLoadingStationsByServiceIdForRadiographyMobileHT,
  getOutputConsistencyByServiceIdForRadiographyMobileHT,
  getRadiationLeakageLevelByServiceIdForRadiographyMobileHT,
  getRadiationProtectionSurveyByServiceIdForRadiographyMobileHT,
  saveTimerPreference,
    saveReportPdfForRadiographyMobileHT } from "../../../../../../api";
import { createRadiographyMobileHTUploadableExcel, RadiographyMobileHTExportData } from "./exportRadiographyMobileHTToExcel";
import { TestExportRegistryProvider, useTestExportRegistry } from "../shared/TestExportRegistry";
import { isExcelFileUrl, resolvePrefillSpreadsheetUrls } from "../../../../../../utils/spreadsheetFile";
import { normalizeCsvComparisonOperator } from "../shared/parseRadiographyStyleTableFormat";

import { useReportPdfSaveOnHeader } from "../shared/useReportPdfSaveOnHeader";
import ReportPdfCaptureHost from "../shared/ReportPdfCaptureHost";
import ViewServiceReportRadiographyMobileHT from "./ViewServiceReport";
import Standards from "../../Standards";
import Notes from "../../Notes";

// Test Components
import CongruenceOfRadiation from "./CongruenceOfRadiation";
import CentralBeamAlignment from "./CentralBeamAlignment";
import EffectiveFocalSpot from "./EffectiveFocalSpot";
import AccuracyOfIrradiationTime from "./AccuracyOfIrradiationTime";
import TotalFilteration from "./TotalFilteration";
import LinearityOfMaLoading from "./LinearityOfMaLoadingStations";
import LinearityOfMasLoading from "./LinearityOfMasLoading";
import ConsistencyOfRadiationOutput from "./ConsistencyOfRadiationOutput";
import RadiationLeakageLevel from "./RadiationLeakageLevel";
import RadiationProtectionSurvey from "./RadiationProtectionSurvey";

type KvpRemark = "PASS" | "FAIL" | "-";

const normalizeKvpStationRemark = (raw: unknown): KvpRemark => {
  const s = String(raw ?? "").trim();
  if (!s || s === "-") return "-";
  const u = s.toUpperCase();
  if (u === "PASS" || u === "P") return "PASS";
  if (u === "FAIL" || u === "F") return "FAIL";
  return "-";
};

interface Standard {
  slNumber: string;
  nomenclature: string;
  make: string;
  model: string;
  SrNo: string;
  range: string;
  certificate: string | null;
  calibrationCertificateNo: string;
  calibrationValidTill: string;
  uncertainity: string;
}

interface DetailsResponse {
  hospitalName: string;
  hospitalAddress: string;
  srfNumber: string;
  machineType: string;
  machineModel: string;
  serialNumber: string;
  engineerAssigned: { name: string };
  qaTests: Array<{ createdAt: string; qaTestReportNumber: string }>;
}

type RadiographyMobileHTProps = { serviceId: string; qaTestDate?: string | null; csvFileUrl?: string | null; csvFileUrls?: string[] };

const RadiographyMobileHTContent: React.FC<RadiographyMobileHTProps> = ({ serviceId, qaTestDate, csvFileUrl, csvFileUrls }) => {
  const exportRegistry = useTestExportRegistry();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const pdfSave = useReportPdfSaveOnHeader();
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [details, setDetails] = useState<DetailsResponse | null>(null);
  const [tools, setTools] = useState<Standard[]>([]);
  const [hasTimer, setHasTimer] = useState<boolean | null>(null); // null = not answered
  const [showTimerModal, setShowTimerModal] = useState(true); // Will be set based on localStorage
  const [awaitingExcelConfig, setAwaitingExcelConfig] = useState(Boolean(csvFileUrl || csvFileUrls?.length));

  const [csvUploading, setCsvUploading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [csvDataVersion, setCsvDataVersion] = useState(0);

  const [csvDataForComponents, setCsvDataForComponents] = useState<{
    congruenceOfRadiation?: any;
    centralBeamAlignment?: any;
    effectiveFocalSpot?: any;
    accuracyOfIrradiationTime?: any;
    totalFiltration?: any;
    totalFilteration?: any;
    linearityOfMaLoading?: any;
    linearityOfMasLoading?: any;
    consistencyOfRadiationOutput?: any;
    radiationLeakageLevel?: any;
    radiationProtectionSurvey?: any;
  }>({});

  const [formData, setFormData] = useState({
    customerName: "",
    address: "",
    srfNumber: "",
    srfDate: "",
    reportULRNumber: "",
    testReportNumber: "",
    issueDate: "",
    nomenclature: "",
    make: "",
    model: "",
    slNumber: "",
    condition: "OK",
    testingProcedureNumber: "",
    pages: "",
    testDate: "",
    testDueDate: "",
    location: "At site",
    temperature: "",
    humidity: "",
    engineerNameRPId: "",
    rpId: "",
        authorizedSignatory: "",
    category: "",
  });
  const [minIssueDate, setMinIssueDate] = useState(""); // QA test submitted date; issue date must be >= this
  const defaultNotes = [
    "The Test Report relates only to the above item only.",
    "Publication or reproduction of this Certificate in any form other than by complete set of the whole report & in the language written, is not permitted without the written consent of ABPL.",
    "Corrections/erasing invalidates the Test Report.",
    "Referred standard for Testing: AERB Test Protocol 2016 - AERB/RF-MED/SC-3 (Rev. 2) Quality Assurance Formats.",
    "Any error in this Report should be brought to our knowledge within 30 days from the date of this report.",
    "Results reported are valid at the time of and under the stated conditions of measurements.",
    "Name, Address & Contact detail is provided by Customer.",
  ];
  const [notes, setNotes] = useState<string[]>(defaultNotes);

  // Check localStorage for timer preference on mount. When QA Raw spreadsheet URL(s) are provided, skip modal — config will be set from Excel in processCSVData (or soft-fail restores modal).
  useEffect(() => {
    if (!serviceId) {
      setShowTimerModal(true);
      setHasTimer(null);
      return;
    }
    if (csvFileUrl || csvFileUrls?.length) {
      setShowTimerModal(false);
      return;
    }
    const stored = localStorage.getItem(`radiography-mobile-ht-timer-${serviceId}`);
    if (stored !== null) {
      setHasTimer(stored === 'true');
      setShowTimerModal(false);
    } else {
      setShowTimerModal(true);
      setHasTimer(null);
    }
  }, [serviceId, csvFileUrl, csvFileUrls]);

  // Close modal and set timer choice
  const handleTimerChoice = async (choice: boolean) => {
    setHasTimer(choice);
    setShowTimerModal(false);
    if (serviceId) {
      localStorage.setItem(`radiography-mobile-ht-timer-${serviceId}`, String(choice));
      try {
        await saveTimerPreference(serviceId, choice);
      } catch (err) {
        console.error("Failed to save timer preference:", err);
      }
    }
  }

  const toolMatchesMachine = (tool: any, machineType: string): boolean => {
    const machines = tool?.applicableMachines;
    if (!Array.isArray(machines) || machines.length === 0) return false;
    const mt = String(machineType || "").trim().toLowerCase();
    return machines.some((m: any) => String(m).trim().toLowerCase() === mt);
  };

  // Fetch initial data
  useEffect(() => {
    const fetchInitialData = async () => {
      if (!serviceId) return;

      try {
        setLoading(true);
        const [detailsRes, toolsRes] = await Promise.all([
          getDetails(serviceId),
          getTools(serviceId),
        ]);

        const data = detailsRes.data;
        const firstTest = data.qaTests[0];
        const srfDateStr = data.completedAt ? new Date(data.completedAt).toISOString().split("T")[0] : (data.orderCreatedAt ? new Date(data.orderCreatedAt).toISOString().split("T")[0] : (firstTest?.createdAt ? firstTest.createdAt.split("T")[0] : ""));
        const testDateSource = firstTest?.qatestSubmittedAt || firstTest?.createdAt;
        const testDateStr = testDateSource ? new Date(testDateSource).toISOString().split("T")[0] : "";
        let testDueDateStr = "";
        if (testDateStr) {
          const d = new Date(testDateStr);
          d.setFullYear(d.getFullYear() + 2);
          d.setDate(d.getDate() - 1);
          testDueDateStr = d.toISOString().split("T")[0];
        }

        setDetails(data);

        setMinIssueDate(testDateStr || "");
        // Pre-fill form from service details
        setFormData({
          customerName: data.hospitalName,
          address: data.hospitalAddress,
          srfNumber: data.srfNumber,
          srfDate: srfDateStr,
          reportULRNumber: firstTest?.reportULRNumber || "",
          testReportNumber: firstTest?.qaTestReportNumber || "",
          issueDate: new Date().toISOString().split("T")[0],
          nomenclature: data.machineType,
          make: "",
          model: data.machineModel,
          slNumber: data.serialNumber,
          condition: "OK",
          testingProcedureNumber: "",
          pages: "",
          testDate: testDateStr,
          testDueDate: testDueDateStr,
          location: "At site",
          temperature: "",
          humidity: "",
          engineerNameRPId: data.engineerAssigned?.name || "",
          rpId: data.rpId || "",
          category: data.category || "",
          authorizedSignatory: "",
        });

        const machineType = String(data.machineType || "Radiography (Mobile) with HT").trim();
        const engineerId =
          data.engineerAssigned?._id ||
          data.engineerAssigned?.id ||
          (typeof data.engineerAssigned === "string" ? data.engineerAssigned : "");
        const machineToolsRes = engineerId
          ? await getAssignedToolsForEngineerByMachine(String(engineerId), machineType).catch(() => null)
          : null;

        const assignedTools = (
          machineToolsRes?.data?.toolsAssigned ||
          toolsRes?.data?.toolsAssigned ||
          []
        ).filter((t: any) => toolMatchesMachine(t, machineType));

        // Map tools
        const mappedTools: Standard[] = assignedTools.map((t: any, i: number) => ({
          slNumber: String(i + 1),
          nomenclature: t.nomenclature,
          make: t.manufacturer || t.make,
          model: t.model,
          SrNo: t.SrNo,
          range: t.range,
          certificate: t.certificate || null,
          calibrationCertificateNo: t.calibrationCertificateNo,
          calibrationValidTill: (t.calibrationValidTill || "").split("T")[0],
          uncertainity: "",
        }));

        setTools(mappedTools);
      } catch (err: any) {
        console.error("Failed to load initial data:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchInitialData();
  }, [serviceId]);

  // Load report header and test IDs
  useEffect(() => {
    const loadReportHeader = async () => {
      if (!serviceId) return;
      try {
        const res = await getReportHeaderForRadiographyMobileHT(serviceId);
        if (res?.exists && res?.data) {
          if (typeof res.data.hasTimer === "boolean") {
            setHasTimer(res.data.hasTimer);
            setShowTimerModal(false);
          }
          // Update form data from report header
          setFormData(prev => ({
            ...prev,
            customerName: res.data.customerName || prev.customerName,
            address: res.data.address || prev.address,
            srfNumber: res.data.srfNumber || prev.srfNumber,
            srfDate: res.data.srfDate || prev.srfDate,
            reportULRNumber: res.data.reportULRNumber || prev.reportULRNumber,
            testReportNumber: res.data.testReportNumber || prev.testReportNumber,
            issueDate: res.data.issueDate || prev.issueDate,
            nomenclature: res.data.nomenclature || prev.nomenclature,
            make: res.data.make || prev.make,
            model: res.data.model || prev.model,
            slNumber: res.data.slNumber || prev.slNumber,
            category: res.data.category || prev.category,
            condition: res.data.condition || prev.condition,
            testingProcedureNumber: res.data.testingProcedureNumber || prev.testingProcedureNumber,
            testDate: res.data.testDate || prev.testDate,
            testDueDate: res.data.testDueDate || prev.testDueDate,
            location: res.data.location || prev.location || "At site",
            temperature: res.data.temperature || prev.temperature,
            humidity: res.data.humidity || prev.humidity,
            engineerNameRPId: res.data.engineerNameRPId || prev.engineerNameRPId,
            rpId: res.data.rpId || prev.rpId,
                        authorizedSignatory: (typeof res.data.authorizedSignatory === "object" ? res.data.authorizedSignatory?._id : res.data.authorizedSignatory) || prev.authorizedSignatory || "",
          }));
          if (res.data.testDate) setMinIssueDate(res.data.testDate);

          // Load existing notes, or use default if none exist
          if (res.data.notes && Array.isArray(res.data.notes) && res.data.notes.length > 0) {
            const notesTexts = res.data.notes.map((n: any) => n.text || n);
            setNotes(notesTexts);
          } else {
            setNotes(defaultNotes);
          }
        }
      } catch (err) {
        console.log("No report header found or failed to load:", err);
      }
    };
    loadReportHeader();
  }, [serviceId]);

  // CSV Parser
  const parseCSV = (text: string): any[] => {
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    if (lines.length === 0) return [];
    const parseLine = (line: string): string[] => {
      const result: string[] = [];
      let current = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') inQuotes = !inQuotes;
        else if (char === "," && !inQuotes) {
          result.push(current.trim());
          current = "";
        } else current += char;
      }
      result.push(current.trim());
      return result;
    };
    const headers = parseLine(lines[0]);
    const data: any[] = [];
    const sectionToTestName: Record<string, string> = {
      "========== CONGRUENCE OF RADIATION ==========": "Congruence of Radiation",
      "========== CENTRAL BEAM ALIGNMENT ==========": "Central Beam Alignment",
      "========== EFFECTIVE FOCAL SPOT ==========": "Effective Focal Spot",
      "========== ACCURACY OF IRRADIATION TIME ==========": "Accuracy of Irradiation Time",
      "========== ACCURACY OF OPERATING POTENTIAL (kVp) & TOTAL FILTRATION ==========": "Total Filtration",
      "========== LINEARITY OF mA LOADING ==========": "Linearity of mA Loading",
      "========== LINEARITY OF mAs LOADING STATIONS ==========": "Linearity of mAs Loading",
      "========== OUTPUT CONSISTENCY ==========": "Output Consistency",
      "========== RADIATION LEAKAGE LEVEL ==========": "Radiation Leakage Level",
      "========== RADIATION PROTECTION SURVEY ==========": "Radiation Protection Survey",
    };
    let currentTestName = "";
    let rowIndexCounter: Record<string, number> = {};
    const rowStartFields = ["CongruenceMeasurement_Dimension", "ObservedTilt_Value", "FocalSpot_FocusType", "IrradiationTime_SetTime", "Measurement_AppliedKvp", "Table2_mAsApplied", "OutputRow_kV", "LeakageMeasurement_Location", "Location_Location"];
    let lastRowStart: Record<string, string> = {};
    for (let i = 1; i < lines.length; i++) {
      const values = parseLine(lines[i]);
      const row: any = {};
      headers.forEach((h, idx) => {
        row[h] = values[idx] ?? "";
      });
      const fieldName = (row["Field Name"] ?? "").trim();
      const value = (row["Value"] ?? "").trim();
      const firstCol = (row[headers[0]] ?? "").trim();
      if (firstCol.startsWith("==========") && firstCol.endsWith("==========")) {
        currentTestName = sectionToTestName[firstCol] ?? "";
        if (currentTestName) {
          rowIndexCounter[currentTestName] = 0;
          lastRowStart[currentTestName] = "";
        }
        continue;
      }
      if (!fieldName || firstCol.startsWith("---")) continue;
      if (currentTestName) {
        const isRowStart = rowStartFields.some((f) => fieldName === f);
        if (isRowStart) {
          const last = lastRowStart[currentTestName];
          if (last === undefined || last === "") {
            rowIndexCounter[currentTestName] = 0;
            lastRowStart[currentTestName] = value;
          } else if (last !== value) {
            rowIndexCounter[currentTestName] = (rowIndexCounter[currentTestName] ?? 0) + 1;
            lastRowStart[currentTestName] = value;
          }
        }
        data.push({
          "Field Name": fieldName,
          Value: value,
          "Row Index": String(rowIndexCounter[currentTestName] ?? 0),
          "Test Name": currentTestName,
        });
      }
    }
    return data;
  };

  // Parse CSV text into row matrix (supports quoted cells)
  const parseTextToRows = (text: string): string[][] => {
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    const parseLine = (line: string): string[] => {
      const result: string[] = [];
      let current = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') inQuotes = !inQuotes;
        else if (char === "," && !inQuotes) {
          result.push(current.trim());
          current = "";
        } else current += char;
      }
      result.push(current.trim());
      return result;
    };
    return lines.map(parseLine);
  };

  const isCArmMobileHTFormat = (text: string): boolean => {
    const firstLine = text.split(/\r?\n/).find((line) => line.trim()) || "";
    return /TEST\s*:/i.test(text) && !/^\s*Field Name\s*,/i.test(firstLine);
  };

  // C-Arm horizontal TEST: layout (column headers + data rows)
  const parseHorizontalMobileHTTemplate = (rows: string[][]): any[] => {
    const data: any[] = [];
    let i = 0;
    const pushRow = (field: string, value: string, rowIndex: number, testName: string) => {
      if (String(value ?? "").trim() === "") return;
      data.push({
        "Field Name": field,
        Value: String(value).trim(),
        "Row Index": String(rowIndex),
        "Test Name": testName,
      });
    };
    const colIdx = (header: string[], ...names: string[]) => {
      for (const name of names) {
        const idx = header.findIndex((h) => h.toLowerCase().includes(name.toLowerCase()));
        if (idx >= 0) return idx;
      }
      return -1;
    };
    const colIdxExact = (header: string[], ...names: string[]) => {
      for (const name of names) {
        const idx = header.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
        if (idx >= 0) return idx;
      }
      return -1;
    };
    const colAtKvp = (header: string[], row: string[]) => {
      const exactIdx = colIdxExact(
        header,
        "Total Filtration At kVp",
        "Total Filtration At kV",
        "At kVp",
        "At kV",
      );
      if (exactIdx >= 0) return row[exactIdx] ?? "";
      const fuzzyIdx = colIdx(header, "Total Filtration At kVp", "At kVp", "At kV");
      return fuzzyIdx >= 0 ? row[fuzzyIdx] ?? "" : "";
    };
    const isMeasCol = (h: string) => /^meas\s*\d+$/i.test(String(h || "").trim());
    const isHeaderLabelCol = (h: string) => /^header\s*\d+$/i.test(String(h || "").trim());
    const resolveMeasValueColumns = (hdr: string[], anchorNames: string[]) => {
      const explicit = hdr
        .map((h, idx) => ({ h: String(h || "").trim(), idx }))
        .filter(({ h }) => isMeasCol(h))
        .sort((a, b) => parseInt(a.h.replace(/^meas\s*/i, ""), 10) - parseInt(b.h.replace(/^meas\s*/i, ""), 10));
      if (explicit.length > 0) return explicit;
      const headerCount = hdr.filter((h) => isHeaderLabelCol(h)).length;
      if (headerCount === 0) return [];
      let anchorIdx = -1;
      for (const name of anchorNames) {
        anchorIdx = colIdx(hdr, name);
        if (anchorIdx >= 0) break;
      }
      if (anchorIdx < 0) return [];
      return Array.from({ length: headerCount }, (_, n) => ({
        h: `Meas ${n + 1}`,
        idx: anchorIdx + 1 + n,
      }));
    };
    const pushMeasFields = (
      row: string[],
      hdr: string[],
      rowIndex: number,
      testName: string,
      fieldPrefix: string,
      anchorNames: string[],
    ) => {
      resolveMeasValueColumns(hdr, anchorNames).forEach(({ h, idx: ci }, mi) => {
        const m = h.match(/^meas\s*(\d+)$/i);
        const measNum = m ? m[1] : String(mi + 1);
        pushRow(`${fieldPrefix}Meas${measNum}`, row[ci] ?? "", rowIndex, testName);
      });
    };
    const toNum = (v: string) => {
      const n = parseFloat(v);
      return isNaN(n) ? null : n;
    };

    const isTestHeader = (r: string[]) => /^TEST\s*:/i.test((r[0] || "").trim());
    while (i < rows.length) {
      if (!isTestHeader(rows[i] || [])) { i++; continue; }
      const title = (rows[i]?.[0] || "").replace(/^TEST\s*:/i, "").trim().toUpperCase();
      i++;
      while (i < rows.length && rows[i].every((c) => !String(c || "").trim())) i++;
      if (i >= rows.length) break;
      let header = rows[i] || [];
      i++;

      if (title.includes("RADIATION PROTECTION SURVEY")) {
        const settingsHeader = header;
        const settingsRow = rows[i] || [];
        i++;
        if (settingsRow.some((c) => String(c || "").trim())) {
          pushRow("SurveyDate", settingsRow[colIdx(settingsHeader, "Survey Date")] ?? "", 0, "Radiation Protection Survey");
          pushRow("HasValidCalibration", settingsRow[colIdx(settingsHeader, "Has Valid Calibration", "Valid Calibration")] ?? "", 0, "Radiation Protection Survey");
          pushRow("AppliedCurrent", settingsRow[colIdx(settingsHeader, "Applied Current")] ?? "", 0, "Radiation Protection Survey");
          pushRow("AppliedVoltage", settingsRow[colIdx(settingsHeader, "Applied Voltage")] ?? "", 0, "Radiation Protection Survey");
          pushRow("ExposureTime", settingsRow[colIdx(settingsHeader, "Exposure Time")] ?? "", 0, "Radiation Protection Survey");
          pushRow("Workload", settingsRow[colIdx(settingsHeader, "Workload")] ?? "", 0, "Radiation Protection Survey");
        }
        while (i < rows.length && rows[i].every((c) => !String(c || "").trim())) i++;
        if (i < rows.length && !isTestHeader(rows[i])) {
          header = rows[i] || [];
          i++;
        }
        let locIdx = 0;
        while (i < rows.length && !isTestHeader(rows[i])) {
          const r = rows[i];
          if (r.some((c) => String(c || "").trim())) {
            pushRow("Location_Location", r[colIdx(header, "Location", "LOCATION")] ?? "", locIdx, "Radiation Protection Survey");
            pushRow("Location_mRPerHr", r[colIdx(header, "MAX. RADIATION", "mR/HR", "MR/HR")] ?? "", locIdx, "Radiation Protection Survey");
            pushRow("Location_Category", r[colIdx(header, "Category", "CATEGORY")] ?? "", locIdx, "Radiation Protection Survey");
            locIdx++;
          }
          i++;
        }
        continue;
      }

      const sectionRows: string[][] = [];
      while (i < rows.length && !isTestHeader(rows[i])) {
        if (rows[i].some((c) => String(c || "").trim())) sectionRows.push(rows[i]);
        i++;
      }

      if (title.includes("CONGRUENCE OF RADIATION")) {
        const testName = "Congruence of Radiation";
        sectionRows.forEach((r, idx) => {
          if (idx === 0) {
            pushRow("TechniqueFactors_FCD", r[colIdx(header, "FFD", "FCD", "FDD")] ?? "", 0, testName);
            pushRow("TechniqueFactors_kV", r[colIdx(header, "kV")] ?? "", 0, testName);
            pushRow("TechniqueFactors_mAs", r[colIdx(header, "mAs")] ?? "", 0, testName);
          }
          pushRow("CongruenceMeasurement_Dimension", r[colIdx(header, "Dimension")] ?? "", idx, testName);
          pushRow("CongruenceMeasurement_ObservedShift", r[colIdx(header, "Observed Shift")] ?? "", idx, testName);
          pushRow("CongruenceMeasurement_EdgeShift", r[colIdx(header, "Edge Shift")] ?? "", idx, testName);
          pushRow("CongruenceMeasurement_PercentFED", r[colIdx(header, "Percent FED", "FED", "% FED")] ?? "", idx, testName);
          pushRow("CongruenceMeasurement_Tolerance", r[colIdx(header, "Tolerance")] ?? "", idx, testName);
        });
      } else if (title.includes("CENTRAL BEAM ALIGNMENT")) {
        const testName = "Central Beam Alignment";
        if (sectionRows.length > 0) {
          const r = sectionRows[0];
          pushRow("TechniqueFactors_FCD", r[colIdx(header, "FFD", "FCD", "FDD")] ?? "", 0, testName);
          pushRow("TechniqueFactors_kV", r[colIdx(header, "kV")] ?? "", 0, testName);
          pushRow("TechniqueFactors_mAs", r[colIdx(header, "mAs")] ?? "", 0, testName);
          pushRow("ObservedTilt_Value", r[colIdx(header, "Observed Tilt", "Observed")] ?? "", 0, testName);
          pushRow("ObservedTilt_Operator", r[colIdx(header, "Observed Op", "Observed Operator")] ?? "", 0, testName);
          pushRow("Tolerance_Value", r[colIdx(header, "Tol Value", "Tolerance Value")] ?? "", 0, testName);
          pushRow("Tolerance_Operator", r[colIdx(header, "Tol Operator", "Tolerance Operator")] ?? "", 0, testName);
        }
      } else if (title.includes("EFFECTIVE FOCAL SPOT")) {
        const testName = "Effective Focal Spot";
        // Radiography Mobile style: FFD row, then 2-col header (Stated/Measured Nominal), then data.
        // Legacy HT: single header with Width/Height columns (and optional FFD on data rows).
        const headerJoined = header.map((h) => String(h || "").trim().toLowerCase()).join(" ");
        const headerIsFfdOnly =
          /^(ffd|fcd|fdd)/i.test(String(header[0] || "").trim()) &&
          !/focus|stated|measured/i.test(headerJoined);

        let colHeader = header;
        let dataRows = sectionRows;
        if (headerIsFfdOnly) {
          const fcd = String(header[1] ?? "").trim();
          if (fcd) pushRow("FCD", fcd, 0, testName);
          if (sectionRows.length > 0) {
            colHeader = sectionRows[0];
            dataRows = sectionRows.slice(1);
          }
        }

        const idxFocus = colIdx(colHeader, "Focus Type", "Focus");
        const idxStatedNom = colIdx(
          colHeader,
          "Stated Focal Spot of Tube (f)",
          "Stated Focal Spot",
          "Stated Nominal",
        );
        const idxMeasNom = colIdx(
          colHeader,
          "Measured Focal Spot (Nominal)",
          "Measured Focal Spot",
          "Measured Nominal",
        );
        const idxStatedW = colIdx(colHeader, "Stated Width");
        const idxStatedH = colIdx(colHeader, "Stated Height");
        const idxMeasW = colIdx(colHeader, "Measured Width");
        const idxMeasH = colIdx(colHeader, "Measured Height");
        const useNominal = idxStatedNom >= 0 && idxMeasNom >= 0;

        dataRows.forEach((r, idx) => {
          if (!headerIsFfdOnly && idx === 0) {
            const fcdEmbedded = r[colIdx(colHeader, "FFD", "FCD", "FDD")] ?? "";
            if (fcdEmbedded) pushRow("FCD", fcdEmbedded, 0, testName);
          }
          const focusType = (idxFocus >= 0 ? r[idxFocus] : r[0]) ?? "";
          if (!String(focusType).trim() || /focus\s*type/i.test(String(focusType))) return;
          pushRow("FocalSpot_FocusType", focusType, idx, testName);
          if (useNominal) {
            const statedNom = r[idxStatedNom] ?? "";
            const measuredNom = r[idxMeasNom] ?? "";
            if (statedNom) pushRow("FocalSpot_StatedNominal", statedNom, idx, testName);
            if (measuredNom) pushRow("FocalSpot_MeasuredNominal", measuredNom, idx, testName);
          } else {
            const sW = (idxStatedW >= 0 ? r[idxStatedW] : r[1]) ?? "";
            const sH = (idxStatedH >= 0 ? r[idxStatedH] : r[2]) ?? "";
            const mW = (idxMeasW >= 0 ? r[idxMeasW] : r[3]) ?? "";
            const mH = (idxMeasH >= 0 ? r[idxMeasH] : r[4]) ?? "";
            if (sW) pushRow("FocalSpot_StatedWidth", sW, idx, testName);
            if (sH) pushRow("FocalSpot_StatedHeight", sH, idx, testName);
            if (mW) pushRow("FocalSpot_MeasuredWidth", mW, idx, testName);
            if (mH) pushRow("FocalSpot_MeasuredHeight", mH, idx, testName);
            const statedNom1 = toNum(String(sW));
            const statedNom2 = toNum(String(sH));
            const statedNominal =
              statedNom1 != null && statedNom2 != null
                ? (statedNom1 + statedNom2) / 2
                : (statedNom1 ?? statedNom2);
            if (statedNominal != null) pushRow("FocalSpot_StatedNominal", String(statedNominal), idx, testName);
            const measuredNom1 = toNum(String(mW));
            const measuredNom2 = toNum(String(mH));
            const measuredNominal =
              measuredNom1 != null && measuredNom2 != null
                ? (measuredNom1 + measuredNom2) / 2
                : (measuredNom1 ?? measuredNom2);
            if (measuredNominal != null) pushRow("FocalSpot_MeasuredNominal", String(measuredNominal), idx, testName);
          }
        });
      } else if (title.includes("ACCURACY OF IRRADIATION TIME")) {
        const testName = "Accuracy of Irradiation Time";
        sectionRows.forEach((r, idx) => {
          if (idx === 0) {
            pushRow("TestConditions_FCD", r[colIdx(header, "FDD", "FCD", "FFD")] ?? "", 0, testName);
            pushRow("TestConditions_kV", r[colIdx(header, "kV")] ?? "", 0, testName);
            pushRow("TestConditions_ma", r[colIdx(header, "mA")] ?? "", 0, testName);
            pushRow("Tolerance_Operator", r[colIdx(header, "Tol Operator", "Tolerance Operator")] ?? "", 0, testName);
            pushRow("Tolerance_Value", r[colIdx(header, "Tol Value", "Tolerance Value")] ?? "", 0, testName);
          }
          pushRow("IrradiationTime_SetTime", r[colIdx(header, "Set Time")] ?? "", idx, testName);
          pushRow("IrradiationTime_MeasuredTime", r[colIdx(header, "Measured Time")] ?? "", idx, testName);
        });
      } else if (title.includes("ACCURACY OF OPERATING POTENTIAL") || title.includes("TOTAL FILTRATION")) {
        const testName = "Total Filtration";
        const isStandaloneTf =
          title.includes("TOTAL FILTRATION") && !title.includes("ACCURACY OF OPERATING POTENTIAL");

        if (isStandaloneTf) {
          sectionRows.forEach((r) => {
            const param = String(r[colIdx(header, "Parameter")] ?? "").trim();
            if (/^TotalFiltration$/i.test(param)) {
              pushRow(
                "TotalFiltration_measured",
                r[colIdx(header, "Measured mm Al", "Measured")] ?? "",
                0,
                testName,
              );
              pushRow(
                "TotalFiltration_required",
                r[colIdx(header, "Required mm Al", "Required")] ?? "",
                0,
                testName,
              );
              pushRow(
                "TotalFiltration_atKvp",
                colAtKvp(header, r),
                0,
                testName,
              );
            }
          });
        } else {
          const hCols = header.filter((h) => isHeaderLabelCol(h));
          sectionRows.forEach((r, idx) => {
            if (idx === 0) {
              pushRow("Tolerance_sign", r[colIdx(header, "Tolerance Sign")] ?? "", 0, testName);
              pushRow("Tolerance_value", r[colIdx(header, "Tolerance Value")] ?? "", 0, testName);
              pushRow("TotalFiltration_measured", r[colIdx(header, "Total Filtration Measured", "Measured")] ?? "", 0, testName);
              pushRow("TotalFiltration_required", r[colIdx(header, "Total Filtration Required", "Required")] ?? "", 0, testName);
              pushRow(
                "TotalFiltration_atKvp",
                colAtKvp(header, r),
                0,
                testName,
              );
              hCols.forEach((_, hi) => {
                const label = r[colIdx(header, `Header ${hi + 1}`)] ?? "";
                if (label) pushRow("MeasHeader", label, 0, testName);
              });
            }
            pushRow("Measurement_AppliedKvp", r[colIdx(header, "Applied kVp", "Applied kV")] ?? "", idx, testName);
            pushMeasFields(r, header, idx, testName, "Measurement_", ["Applied kVp", "Applied kV"]);
            const avgKvp = r[colIdx(header, "Average kVp", "Average", "Avg kVp")] ?? "";
            if (avgKvp) pushRow("Measurement_AverageKvp", avgKvp, idx, testName);
            const remark = r[colIdx(header, "Remarks", "Remark")] ?? "";
            if (remark) pushRow("Measurement_remarks", remark, idx, testName);
          });
        }
      } else if (title.includes("LINEARITY OF MA LOADING")) {
        const testName = "Linearity of mA Loading";
        const hCols = header.filter((h) => isHeaderLabelCol(h));
        sectionRows.forEach((r, idx) => {
          if (idx === 0) {
            pushRow("Table1_FCD", r[colIdx(header, "FDD", "FCD", "FFD")] ?? "", 0, testName);
            pushRow("Table1_kV", r[colIdx(header, "kV")] ?? "", 0, testName);
            pushRow("Table1_Time", r[colIdx(header, "Time")] ?? "", 0, testName);
            pushRow("ToleranceOperator", r[colIdx(header, "Tol Operator", "Tolerance Operator")] ?? "", 0, testName);
            pushRow("Tolerance", r[colIdx(header, "Tol Value", "Tolerance")] ?? "", 0, testName);
            hCols.forEach((_, hi) => {
              const label = r[colIdx(header, `Header ${hi + 1}`)] ?? "";
              if (label) pushRow("MeasHeader", label, 0, testName);
            });
          }
          pushRow("Table2_mAsApplied", r[colIdx(header, "mA Applied", "mA")] ?? "", idx, testName);
          pushMeasFields(r, header, idx, testName, "Table2_", ["mA Applied", "mA"]);
        });
      } else if (title.includes("LINEARITY OF MAS LOADING")) {
        const testName = "Linearity of mAs Loading";
        const hCols = header.filter((h) => isHeaderLabelCol(h));
        sectionRows.forEach((r, idx) => {
          if (idx === 0) {
            pushRow("Table1_FCD", r[colIdx(header, "FDD", "FCD", "FFD")] ?? "", 0, testName);
            pushRow("Table1_kV", r[colIdx(header, "kV")] ?? "", 0, testName);
            pushRow("ToleranceOperator", r[colIdx(header, "Tol Operator", "Tolerance Operator")] ?? "", 0, testName);
            pushRow("Tolerance", r[colIdx(header, "Tol Value", "Tolerance")] ?? "", 0, testName);
            hCols.forEach((_, hi) => {
              const label = r[colIdx(header, `Header ${hi + 1}`)] ?? "";
              if (label) pushRow("MeasHeader", label, 0, testName);
            });
          }
          pushRow("Table2_mAsApplied", r[colIdx(header, "mAs", "mAs Range", "mAs Applied")] ?? "", idx, testName);
          pushMeasFields(r, header, idx, testName, "Table2_", ["mAs", "mAs Range", "mAs Applied"]);
        });
      } else if (title.includes("OUTPUT CONSISTENCY")) {
        const testName = "Output Consistency";
        const hCols = header.filter((h) => isHeaderLabelCol(h));
        sectionRows.forEach((r, idx) => {
          if (idx === 0) {
            pushRow("FFD", r[colIdx(header, "FDD", "FFD", "FCD")] ?? "", 0, testName);
            pushRow("Tolerance_Operator", r[colIdx(header, "Tol Operator", "Tolerance Operator")] ?? "", 0, testName);
            pushRow("Tolerance_Value", r[colIdx(header, "Tol Value", "Tolerance")] ?? "", 0, testName);
            hCols.forEach((_, hi) => {
              const label = r[colIdx(header, `Header ${hi + 1}`)] ?? "";
              if (label) pushRow("MeasHeader", label, 0, testName);
            });
          }
          pushRow("OutputRow_kV", r[colIdx(header, "kV", "kVp")] ?? "", idx, testName);
          pushRow("OutputRow_mAs", r[colIdx(header, "mAs")] ?? "", idx, testName);
          pushMeasFields(r, header, idx, testName, "OutputRow_", ["mAs"]);
        });
      } else if (title.includes("RADIATION LEAKAGE")) {
        const testName = "Radiation Leakage Level";
        sectionRows.forEach((r, idx) => {
          if (idx === 0) {
            pushRow("Settings_FCD", r[colIdx(header, "FDD", "FCD", "FFD")] ?? "", 0, testName);
            pushRow("Settings_kV", r[colIdx(header, "kV")] ?? "", 0, testName);
            pushRow("Settings_ma", r[colIdx(header, "mA")] ?? "", 0, testName);
            pushRow("Settings_Time", r[colIdx(header, "Time")] ?? "", 0, testName);
            pushRow("Workload", r[colIdx(header, "Workload")] ?? "", 0, testName);
            pushRow("ToleranceValue", r[colIdx(header, "Tol Value", "Tolerance Value")] ?? "", 0, testName);
            pushRow("ToleranceOperator", normalizeCsvComparisonOperator(r[colIdx(header, "Tol Operator", "Tolerance Operator")] ?? ""), 0, testName);
          }
          const loc = r[colIdx(header, "Location")] ?? "";
          if (loc) {
            pushRow("LeakageMeasurement_Location", loc, idx, testName);
            pushRow("LeakageMeasurement_Left", r[colIdx(header, "Left")] ?? "", idx, testName);
            pushRow("LeakageMeasurement_Right", r[colIdx(header, "Right")] ?? "", idx, testName);
            pushRow("LeakageMeasurement_Front", r[colIdx(header, "Front")] ?? "", idx, testName);
            pushRow("LeakageMeasurement_Back", r[colIdx(header, "Back")] ?? "", idx, testName);
            pushRow("LeakageMeasurement_Top", r[colIdx(header, "Top")] ?? "", idx, testName);
          }
        });
      }
    }
    return data;
  };

  // Parse Dental-style table CSV (RadiographyMobileHT_Test_Data_Template_WithTimer.csv)
  // into the same internal "Field Name"/"Value"/"Row Index"/"Test Name" rows used by processCSVData.
  const parseTableCSVToRows = (text: string): any[] => {
    const lines = text.split(/\r?\n/);
    const rows: any[] = [];

    const pushRow = (testName: string, fieldName: string, value: string, rowIndex: number) => {
      rows.push({
        "Field Name": fieldName,
        Value: value,
        "Row Index": String(Number.isFinite(rowIndex) ? rowIndex : 0),
        "Test Name": testName,
      });
    };

    let i = 0;
    while (i < lines.length) {
      const raw = lines[i].trim();
      if (!raw) { i++; continue; }

      if (raw.startsWith("TEST:")) {
        const label = raw.slice(5).trim();

        // 1) Congruence of Radiation
        if (label === "CONGRUENCE OF RADIATION") {
          const testName = "Congruence of Radiation";
          const cond = (lines[i + 1] || "").split(",");
          const fcd = cond[1] || "";
          const kv = cond[3] || "";
          const mas = cond[5] || "";
          if (fcd) pushRow(testName, "TechniqueFactors_FCD", fcd, 0);
          if (kv) pushRow(testName, "TechniqueFactors_kV", kv, 0);
          if (mas) pushRow(testName, "TechniqueFactors_mAs", mas, 0);

          let rowIdx = 0;
          let j = i + 3; // skip header
          while (j < lines.length) {
            const l = lines[j].trim();
            if (!l || l.startsWith("TEST:")) break;
            const cells = l.split(",");
            const dim = (cells[0] || "").trim();
            const obs = (cells[1] || "").trim();
            const edge = (cells[2] || "").trim();
            const fed = (cells[3] || "").trim();
            const tol = (cells[4] || "").trim();
            if (dim) {
              pushRow(testName, "CongruenceMeasurement_Dimension", dim, rowIdx);
              if (obs) pushRow(testName, "CongruenceMeasurement_ObservedShift", obs, rowIdx);
              if (edge) pushRow(testName, "CongruenceMeasurement_EdgeShift", edge, rowIdx);
              if (fed) pushRow(testName, "CongruenceMeasurement_PercentFED", fed, rowIdx);
              if (tol) pushRow(testName, "CongruenceMeasurement_Tolerance", tol, rowIdx);
              rowIdx++;
            }
            j++;
          }
          i = j;
          continue;
        }

        // 2) CENTRAL BEAM ALIGNMENT
        if (label === "CENTRAL BEAM ALIGNMENT") {
          const testName = "Central Beam Alignment";
          const cond = (lines[i + 1] || "").split(",");
          const fcd = cond[1] || "";
          const kv = cond[3] || "";
          const mas = cond[5] || "";
          if (fcd) pushRow(testName, "TechniqueFactors_FCD", fcd, 0);
          if (kv) pushRow(testName, "TechniqueFactors_kV", kv, 0);
          if (mas) pushRow(testName, "TechniqueFactors_mAs", mas, 0);

          const obsLine = (lines[i + 2] || "").split(",");
          const tiltVal = obsLine[1] || "";
          if (tiltVal) pushRow(testName, "ObservedTilt_Value", tiltVal, 0);

          const tolOpLine = (lines[i + 3] || "").split(",");
          const tolOp = (tolOpLine[1] || "").trim();
          if (tolOp) pushRow(testName, "ObservedTilt_Operator", tolOp, 0);

          const tolValLine = (lines[i + 4] || "").split(",");
          const tolVal = (tolValLine[1] || "").trim();
          if (tolVal) pushRow(testName, "Tolerance_Value", tolVal, 0);
          // tolerance operator remains same as ObservedTilt_Operator
          i += 5;
          continue;
        }

        // 3) EFFECTIVE FOCAL SPOT (2 columns like Radiography Mobile; legacy 4-col still supported)
        if (label === "EFFECTIVE FOCAL SPOT") {
          const testName = "Effective Focal Spot";
          const cond = (lines[i + 1] || "").split(",");
          const fcd = cond[1] || "";
          if (fcd) pushRow(testName, "FCD", fcd, 0);

          const header = (lines[i + 2] || "").split(",").map((h) => (h || "").trim().toLowerCase());
          const colIndex = (predicates: ((h: string) => boolean)[]) =>
            header.findIndex((h) => predicates.some((p) => p(h)));
          const idxFocus = colIndex([(h) => h.includes("focus")]);
          const idxStatedNom = colIndex([
            (h) => h.includes("stated focal") || h.includes("stated nominal"),
          ]);
          const idxMeasNom = colIndex([
            (h) => h.includes("measured focal") || (h.includes("measured") && h.includes("nominal")),
          ]);
          const idxStatedW = colIndex([(h) => h.includes("stated width")]);
          const idxStatedH = colIndex([(h) => h.includes("stated height")]);
          const idxMeasW = colIndex([(h) => h.includes("measured width")]);
          const idxMeasH = colIndex([(h) => h.includes("measured height")]);
          const useNominal = idxStatedNom >= 0 && idxMeasNom >= 0;

          let rowIdx = 0;
          let j = i + 3;
          while (j < lines.length) {
            const l = lines[j].trim();
            if (!l || l.startsWith("TEST:")) break;
            const cells = l.split(",");
            const get = (idx: number) => (idx >= 0 ? (cells[idx] || "").trim() : "");
            const fType = get(idxFocus >= 0 ? idxFocus : 0);
            if (fType && !/^focus\s*type$/i.test(fType)) {
              pushRow(testName, "FocalSpot_FocusType", fType, rowIdx);
              if (useNominal) {
                const statedNom = get(idxStatedNom);
                const measuredNom = get(idxMeasNom);
                if (statedNom) pushRow(testName, "FocalSpot_StatedNominal", statedNom, rowIdx);
                if (measuredNom) pushRow(testName, "FocalSpot_MeasuredNominal", measuredNom, rowIdx);
              } else {
                const sW = get(idxStatedW >= 0 ? idxStatedW : 1);
                const sH = get(idxStatedH >= 0 ? idxStatedH : 2);
                const mW = get(idxMeasW >= 0 ? idxMeasW : 3);
                const mH = get(idxMeasH >= 0 ? idxMeasH : 4);
                if (sW) pushRow(testName, "FocalSpot_StatedWidth", sW, rowIdx);
                if (sH) pushRow(testName, "FocalSpot_StatedHeight", sH, rowIdx);
                if (mW) pushRow(testName, "FocalSpot_MeasuredWidth", mW, rowIdx);
                if (mH) pushRow(testName, "FocalSpot_MeasuredHeight", mH, rowIdx);
                const toN = (v: string) => {
                  const n = parseFloat(v);
                  return isNaN(n) ? null : n;
                };
                const statedNom1 = toN(sW);
                const statedNom2 = toN(sH);
                const statedNominal =
                  statedNom1 != null && statedNom2 != null
                    ? (statedNom1 + statedNom2) / 2
                    : (statedNom1 ?? statedNom2);
                if (statedNominal != null) pushRow(testName, "FocalSpot_StatedNominal", String(statedNominal), rowIdx);
                const measuredNom1 = toN(mW);
                const measuredNom2 = toN(mH);
                const measuredNominal =
                  measuredNom1 != null && measuredNom2 != null
                    ? (measuredNom1 + measuredNom2) / 2
                    : (measuredNom1 ?? measuredNom2);
                if (measuredNominal != null) pushRow(testName, "FocalSpot_MeasuredNominal", String(measuredNominal), rowIdx);
              }
              rowIdx++;
            }
            j++;
          }
          i = j;
          continue;
        }

        // 4) ACCURACY OF IRRADIATION TIME
        if (label === "ACCURACY OF IRRADIATION TIME") {
          const testName = "Accuracy of Irradiation Time";
          const cond = (lines[i + 1] || "").split(",");
          const fcd = cond[1] || "";
          const kv = cond[3] || "";
          const ma = cond[5] || "";
          if (fcd) pushRow(testName, "TestConditions_FCD", fcd, 0);
          if (kv) pushRow(testName, "TestConditions_kV", kv, 0);
          if (ma) pushRow(testName, "TestConditions_ma", ma, 0);

          let rowIdx = 0;
          let j = i + 3; // data rows
          while (j < lines.length) {
            const l = lines[j].trim();
            if (!l || l.startsWith("TEST:")) break;
            const cells = l.split(",");
            const setT = (cells[0] || "").trim();
            const measT = (cells[1] || "").trim();
            if (setT || measT) {
              if (setT) pushRow(testName, "IrradiationTime_SetTime", setT, rowIdx);
              if (measT) pushRow(testName, "IrradiationTime_MeasuredTime", measT, rowIdx);
              rowIdx++;
            } else {
              const labelCell = (cells[0] || "").trim();
              const valCell = (cells[1] || "").trim();
              if (labelCell === "Tolerance Operator") pushRow(testName, "Tolerance_Operator", valCell, 0);
              if (labelCell.startsWith("Tolerance Value")) pushRow(testName, "Tolerance_Value", valCell, 0);
            }
            j++;
          }
          i = j;
          continue;
        }

        // 5) ACCURACY OF OPERATING POTENTIAL (kVp) & TOTAL FILTRATION
        if (/^ACCURACY OF OPERATING POTENTIAL\s*\(KVP\)\s*&\s*TOTAL FILTRATION$/i.test(label)) {
          const testName = "Total Filtration";
          const headerLine = (lines[i + 1] || "").trim();
          const headerCells = headerLine.split(",").map((c) => c.trim());

          // Horizontal layout (column headers in one row — RadiographyMobileHT template)
          if (/^Tolerance Sign$/i.test(headerCells[0] || "")) {
            const colIdxExact = (...names: string[]) => {
              for (const name of names) {
                const idx = headerCells.findIndex((h) => h.toLowerCase() === name.toLowerCase());
                if (idx >= 0) return idx;
              }
              return -1;
            };
            const colIdx = (...names: string[]) => {
              for (const name of names) {
                const idx = headerCells.findIndex((h) => h.toLowerCase().includes(name.toLowerCase()));
                if (idx >= 0) return idx;
              }
              return -1;
            };
            const colAtKvp = (row: string[]) => {
              const exactIdx = colIdxExact(
                "Total Filtration At kVp",
                "Total Filtration At kV",
                "At kVp",
                "At kV",
              );
              if (exactIdx >= 0) return row[exactIdx] ?? "";
              const fuzzyIdx = colIdx("Total Filtration At kVp", "At kVp", "At kV");
              return fuzzyIdx >= 0 ? row[fuzzyIdx] ?? "" : "";
            };
            const isHeaderLabelCol = (h: string) => /^header\s*\d+$/i.test(h);
            const isMeasCol = (h: string) => /^meas\s*\d+$/i.test(h);
            const hCols = headerCells.filter((h) => isHeaderLabelCol(h));
            const dataRow = (lines[i + 2] || "").split(",").map((c) => c.trim());

            const tolSign = dataRow[colIdx("Tolerance Sign")] ?? "";
            const tolVal = dataRow[colIdx("Tolerance Value")] ?? "";
            const tfMeasured = dataRow[colIdx("Total Filtration Measured", "Measured")] ?? "";
            const tfRequired = dataRow[colIdx("Total Filtration Required", "Required")] ?? "";
            const tfAtKvp = colAtKvp(dataRow);
            if (tolSign) pushRow(testName, "Tolerance_sign", tolSign, 0);
            if (tolVal) pushRow(testName, "Tolerance_value", tolVal, 0);
            if (tfMeasured) pushRow(testName, "TotalFiltration_measured", tfMeasured, 0);
            if (tfRequired) pushRow(testName, "TotalFiltration_required", tfRequired, 0);
            if (tfAtKvp) pushRow(testName, "TotalFiltration_atKvp", tfAtKvp, 0);
            hCols.forEach((_, hi) => {
              const label = dataRow[colIdx(`Header ${hi + 1}`)] ?? "";
              if (label) pushRow(testName, "MeasHeader", label, 0);
            });

            let rowIdx = 0;
            let j = i + 2;
            for (; j < lines.length; j++) {
              const l = lines[j].trim();
              if (!l || l.startsWith("TEST:")) break;
              const cells = l.split(",").map((c) => c.trim());
              const kvp = cells[colIdx("Applied kVp", "Applied kV")] ?? "";
              if (!kvp || isNaN(Number(kvp))) continue;
              pushRow(testName, "Measurement_AppliedKvp", kvp, rowIdx);
              const measCols = headerCells
                .map((h, idx) => ({ h, idx }))
                .filter(({ h }) => isMeasCol(h));
              if (measCols.length > 0) {
                measCols.forEach(({ h, idx }, mi) => {
                  const m = h.match(/^meas\s*(\d+)$/i);
                  const measNum = m ? m[1] : String(mi + 1);
                  const val = cells[idx] ?? "";
                  if (val) pushRow(testName, `Measurement_Meas${measNum}`, val, rowIdx);
                });
              } else if (hCols.length > 0) {
                const anchorIdx = colIdx("Applied kVp", "Applied kV");
                for (let mi = 0; mi < hCols.length; mi++) {
                  const val = cells[anchorIdx + 1 + mi] ?? "";
                  if (val) pushRow(testName, `Measurement_Meas${mi + 1}`, val, rowIdx);
                }
              }
              const remark = cells[colIdx("Remarks", "Remark")] ?? "";
              if (remark) pushRow(testName, "Measurement_remarks", remark, rowIdx);
              rowIdx++;
            }
            i = j;
            continue;
          }

          let j = i + 1;
          // Legacy vertical tolerance rows
          for (; j < lines.length; j++) {
            const l = lines[j].trim();
            if (!l) continue;
            if (/^Applied kVp/i.test(l)) break;
            const cells = l.split(",");
            const labelCell = (cells[0] || "").trim();
            const valCell = (cells[1] || "").trim();
            if (labelCell === "Tolerance Sign") pushRow(testName, "Tolerance_sign", valCell, 0);
            if (labelCell.startsWith("Tolerance Value")) pushRow(testName, "Tolerance_value", valCell, 0);
            if (labelCell.startsWith("Total Filtration Measured")) pushRow(testName, "TotalFiltration_measured", valCell, 0);
            if (labelCell.startsWith("Total Filtration Required")) pushRow(testName, "TotalFiltration_required", valCell, 0);
            if (labelCell.startsWith("Total Filtration At kVp") || labelCell.startsWith("Total Filtration At kV")) {
              pushRow(testName, "TotalFiltration_atKvp", valCell, 0);
            }
          }
          const legacyHeaderCells = (lines[j] || "").split(",").map((c) => c.trim());
          const isMeta = (h: string) => /^(avg|average|mean|remark|remarks|result)$/i.test(h);
          let stationCount = 0;
          if (/^Applied kVp$/i.test(legacyHeaderCells[0] || "")) {
            for (let c = 1; c < legacyHeaderCells.length; c++) {
              if (!legacyHeaderCells[c] || isMeta(legacyHeaderCells[c])) break;
              stationCount++;
            }
          }
          for (let c = 1; c <= stationCount; c++) {
            const h = legacyHeaderCells[c];
            if (h) pushRow(testName, "MeasHeader", h, 0);
          }
          let rowIdx = 0;
          j++;
          for (; j < lines.length; j++) {
            const l = lines[j].trim();
            if (!l || l.startsWith("TEST:")) break;
            const cells = l.split(",").map((c) => c.trim());
            const kvp = cells[0] || "";
            if (!kvp || isNaN(Number(kvp))) continue;
            pushRow(testName, "Measurement_AppliedKvp", kvp, rowIdx);
            const measCount =
              stationCount > 0
                ? stationCount
                : Math.max(0, cells.length - 1 - (cells.some((c, ci) => ci > 0 && /^(pass|fail|-)$/i.test(c)) ? 1 : 0));
            for (let c = 0; c < measCount; c++) {
              const val = cells[c + 1];
              if (val !== undefined && val !== "") {
                pushRow(testName, `Measurement_Meas${c + 1}`, val, rowIdx);
              }
            }
            const avgIdx = measCount + 1;
            const remarkIdx = measCount + 2;
            if (cells[avgIdx] && !/^(pass|fail|-)$/i.test(cells[avgIdx])) {
              pushRow(testName, "Measurement_AverageKvp", cells[avgIdx], rowIdx);
            }
            const remark = cells[remarkIdx] ?? (cells[avgIdx] && /^(pass|fail|-)$/i.test(cells[avgIdx]) ? cells[avgIdx] : "");
            if (remark) pushRow(testName, "Measurement_remarks", remark, rowIdx);
            rowIdx++;
          }
          i = j;
          continue;
        }

        // 6) LINEARITY OF mA LOADING
        if (label === "LINEARITY OF mA LOADING") {
          const testName = "Linearity of mA Loading";
          const cond = (lines[i + 1] || "").split(",");
          const fcd = cond[1] || "";
          const kv = cond[3] || "";
          const timeIdx = cond.findIndex((c, idx) => idx > 0 && /time/i.test(String(c || "").trim()));
          const time = timeIdx >= 0 && cond[timeIdx + 1] != null ? String(cond[timeIdx + 1]).trim() : (cond[5] || "");
          if (fcd) pushRow(testName, "Table1_FCD", fcd, 0);
          if (kv) pushRow(testName, "Table1_kV", kv, 0);
          if (time) pushRow(testName, "Table1_Time", time, 0);

          let rowIdx = 0;
          let j = i + 3; // data rows
          while (j < lines.length) {
            const l = lines[j].trim();
            if (!l || l.startsWith("TEST:")) break;
            const cells = l.split(",");
            const mAs = (cells[0] || "").trim();
            if (mAs && !isNaN(Number(mAs))) {
              pushRow(testName, "Table2_mAsApplied", mAs, rowIdx);
              if (cells[1] !== undefined) pushRow(testName, "Table2_Meas1", cells[1], rowIdx);
              if (cells[2] !== undefined) pushRow(testName, "Table2_Meas2", cells[2], rowIdx);
              if (cells[3] !== undefined) pushRow(testName, "Table2_Meas3", cells[3], rowIdx);
              rowIdx++;
            } else {
              const labelCell = (cells[0] || "").trim();
              const valCell = (cells[1] || "").trim();
              if (labelCell === "Tolerance") pushRow(testName, "Tolerance", valCell, 0);
              if (labelCell === "Tolerance Operator") pushRow(testName, "ToleranceOperator", valCell, 0);
            }
            j++;
          }
          i = j;
          continue;
        }

        // 7) OUTPUT CONSISTENCY
        if (label === "OUTPUT CONSISTENCY") {
          const testName = "Output Consistency";
          const ffdLine = (lines[i + 1] || "").split(",");
          const ffd = ffdLine[1] || "";
          if (ffd) pushRow(testName, "FFD", ffd, 0);

          const dataLine = lines[i + 3] || "";
          const cells = dataLine.split(",");
          let rowIdx = 0;
          const kv = (cells[0] || "").trim();
          const mas = (cells[1] || "").trim();
          if (kv) pushRow(testName, "OutputRow_kV", kv, rowIdx);
          if (mas) pushRow(testName, "OutputRow_mAs", mas, rowIdx);
          for (let c = 2; c < cells.length; c++) {
            const v = (cells[c] || "").trim();
            if (!v) continue;
            const measIdx = c - 1;
            pushRow(testName, `OutputRow_Meas${measIdx}`, v, rowIdx);
          }

          // tolerance lines
          for (let j = i + 4; j < Math.min(lines.length, i + 8); j++) {
            const l = lines[j].trim();
            if (!l) break;
            const parts = l.split(",");
            const labelCell = (parts[0] || "").trim();
            const valCell = (parts[1] || "").trim();
            if (labelCell === "Tolerance Operator") pushRow(testName, "Tolerance_Operator", valCell, 0);
            if (labelCell.startsWith("Tolerance")) pushRow(testName, "Tolerance_Value", valCell, 0);
          }
          i += 6;
          continue;
        }

        // 8) RADIATION LEAKAGE LEVEL
        if (label === "RADIATION LEAKAGE LEVEL") {
          const testName = "Radiation Leakage Level";
          const cond = (lines[i + 1] || "").split(",");
          const fcd = cond[1] || "";
          const kv = cond[3] || "";
          const ma = cond[5] || "";
          const time = cond[7] || "";
          const workload = cond[9] || "";
          if (fcd) pushRow(testName, "Settings_FCD", fcd, 0);
          if (kv) pushRow(testName, "Settings_kV", kv, 0);
          if (ma) pushRow(testName, "Settings_ma", ma, 0);
          if (time) pushRow(testName, "Settings_Time", time, 0);
          if (workload) pushRow(testName, "Workload", workload, 0);

          const tolValLine = (lines[i + 2] || "").split(",");
          const tolVal = tolValLine[1] || "";
          if (tolVal) pushRow(testName, "ToleranceValue", tolVal, 0);
          const tolOpLine = (lines[i + 3] || "").split(",");
          const tolOp = tolOpLine[1] || "";
          if (tolOp) pushRow(testName, "ToleranceOperator", normalizeCsvComparisonOperator(tolOp), 0);

          // location header at i+4, rows at i+5+
          let rowIdx = 0;
          let j = i + 5;
          while (j < lines.length) {
            const l = lines[j].trim();
            if (!l || l.startsWith("TEST:")) break;
            const cells = l.split(",");
            const loc = (cells[0] || "").trim();
            if (loc) {
              pushRow(testName, "LeakageMeasurement_Location", loc, rowIdx);
              if (cells[1] !== undefined) pushRow(testName, "LeakageMeasurement_Left", cells[1], rowIdx);
              if (cells[2] !== undefined) pushRow(testName, "LeakageMeasurement_Right", cells[2], rowIdx);
              if (cells[3] !== undefined) pushRow(testName, "LeakageMeasurement_Front", cells[3], rowIdx);
              if (cells[4] !== undefined) pushRow(testName, "LeakageMeasurement_Back", cells[4], rowIdx);
              if (cells[5] !== undefined) pushRow(testName, "LeakageMeasurement_Top", cells[5], rowIdx);
              rowIdx++;
            }
            j++;
          }
          i = j;
          continue;
        }

        // 9) RADIATION PROTECTION SURVEY
        if (label === "RADIATION PROTECTION SURVEY") {
          const testName = "Radiation Protection Survey";
          const header = (lines[i + 1] || "").split(",");
          const vals = (lines[i + 2] || "").split(",");
          const getVal = (labelStr: string): string => {
            const idx = header.findIndex((h) => h.trim() === labelStr);
            return idx >= 0 ? (vals[idx] || "").trim() : "";
          };
          const surveyDate = getVal("Survey Date");
          const hasValid = getVal("Has Valid Calibration");
          const appliedCurrent = getVal("Applied Current (mA)");
          const appliedVoltage = getVal("Applied Voltage (kV)");
          const exposureTime = getVal("Exposure Time (s)");
          const workload = getVal("Workload (mA.min/week)");
          if (surveyDate) pushRow(testName, "SurveyDate", surveyDate, 0);
          if (hasValid) pushRow(testName, "HasValidCalibration", hasValid, 0);
          if (appliedCurrent) pushRow(testName, "AppliedCurrent", appliedCurrent, 0);
          if (appliedVoltage) pushRow(testName, "AppliedVoltage", appliedVoltage, 0);
          if (exposureTime) pushRow(testName, "ExposureTime", exposureTime, 0);
          if (workload) pushRow(testName, "Workload", workload, 0);

          // LOCATION rows
          let rowIdx = 0;
          let j = i + 4;
          while (j < lines.length) {
            const l = lines[j].trim();
            if (!l || l.startsWith("TEST:")) break;
            const cells = l.split(",");
            const loc = (cells[0] || "").trim();
            if (loc) {
              const mR = (cells[1] || "").trim();
              const cat = (cells[2] || "").trim();
              pushRow(testName, "Location_Location", loc, rowIdx);
              if (mR) pushRow(testName, "Location_mRPerHr", mR, rowIdx);
              if (cat) pushRow(testName, "Location_Category", cat, rowIdx);
              rowIdx++;
            }
            j++;
          }
          i = j;
          continue;
        }
      }

      i++;
    }

    return rows;
  };

  const parseExcelToCSVFormat = (workbook: XLSX.WorkBook): any[] => {
    const data: any[] = [];
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const jsonData = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" }) as any[][];
    if (jsonData.length === 0) return data;
    let headerRow = 0;
    let fieldCol = 0;
    let valueCol = 1;
    for (let i = 0; i < Math.min(10, jsonData.length); i++) {
      const row = jsonData[i];
      for (let j = 0; j < (row?.length ?? 0); j++) {
        const cell = String(row[j] ?? "").trim().toLowerCase();
        if (cell === "field name" || cell === "fieldname") {
          headerRow = i;
          fieldCol = j;
        } else if (cell === "value") valueCol = j;
      }
    }
    const sectionToTestName: Record<string, string> = {
      "========== CONGRUENCE OF RADIATION ==========": "Congruence of Radiation",
      "========== CENTRAL BEAM ALIGNMENT ==========": "Central Beam Alignment",
      "========== EFFECTIVE FOCAL SPOT ==========": "Effective Focal Spot",
      "========== ACCURACY OF IRRADIATION TIME ==========": "Accuracy of Irradiation Time",
      "========== ACCURACY OF OPERATING POTENTIAL (kVp) & TOTAL FILTRATION ==========": "Total Filtration",
      "========== LINEARITY OF mA LOADING ==========": "Linearity of mA Loading",
      "========== LINEARITY OF mAs LOADING STATIONS ==========": "Linearity of mAs Loading",
      "========== OUTPUT CONSISTENCY ==========": "Output Consistency",
      "========== RADIATION LEAKAGE LEVEL ==========": "Radiation Leakage Level",
      "========== RADIATION PROTECTION SURVEY ==========": "Radiation Protection Survey",
    };
    let currentTestName = "";
    let rowIndexCounter: Record<string, number> = {};
    const rowStartFields = ["CongruenceMeasurement_Dimension", "ObservedTilt_Value", "FocalSpot_FocusType", "IrradiationTime_SetTime", "Measurement_AppliedKvp", "Table2_mAsApplied", "OutputRow_kV", "LeakageMeasurement_Location", "Location_Location"];
    let lastRowStart: Record<string, string> = {};
    for (let i = headerRow + 1; i < jsonData.length; i++) {
      const row = jsonData[i] ?? [];
      const fieldName = String(row[fieldCol] ?? "").trim();
      const value = String(row[valueCol] ?? "").trim();
      if (fieldName.startsWith("==========") && fieldName.endsWith("==========")) {
        currentTestName = sectionToTestName[fieldName] ?? "";
        if (currentTestName) {
          rowIndexCounter[currentTestName] = 0;
          lastRowStart[currentTestName] = "";
        }
        continue;
      }
      if (!fieldName || fieldName.startsWith("---")) continue;
      if (currentTestName) {
        const isRowStart = rowStartFields.some((f) => fieldName === f);
        if (isRowStart) {
          const last = lastRowStart[currentTestName];
          if (last === undefined || last === "") {
            rowIndexCounter[currentTestName] = 0;
            lastRowStart[currentTestName] = value;
          } else if (last !== value) {
            rowIndexCounter[currentTestName] = (rowIndexCounter[currentTestName] ?? 0) + 1;
            lastRowStart[currentTestName] = value;
          }
        }
        data.push({
          "Field Name": fieldName,
          Value: value,
          "Row Index": String(rowIndexCounter[currentTestName] ?? 0),
          "Test Name": currentTestName,
        });
      }
    }
    return data;
  };

  const parseWorkbookToRows = (workbook: XLSX.WorkBook): any[] => {
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const jsonData = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" }) as any[][];
    if (jsonData.length === 0) return [];
    let startRow = 0;
    for (let r = 0; r < Math.min(jsonData.length, 15); r++) {
      const cell = String(jsonData[r]?.[0] ?? "").trim();
      if (/^TEST\s*:/i.test(cell)) {
        startRow = r;
        break;
      }
    }
    const rowsFromStart = jsonData
      .slice(startRow)
      .map((row) => (row ?? []).map((cell) => String(cell ?? "")));
    const firstCell = String(rowsFromStart[0]?.[0] ?? "").trim();
    if (/^TEST\s*:/i.test(firstCell)) {
      return parseHorizontalMobileHTTemplate(rowsFromStart);
    }
    return parseExcelToCSVFormat(workbook);
  };

  // When applyConfigFromExcel is true (file from ServiceDetails2 redirect), infer hasTimer from Excel and skip timer modal.
  const processCSVData = async (csvData: any[], applyConfigFromExcel?: boolean) => {
    try {
      setCsvUploading(true);
      const grouped: Record<string, any[]> = {};
      csvData.forEach((row) => {
        const name = (row["Test Name"] ?? "").trim();
        if (name) {
          if (!grouped[name]) grouped[name] = [];
          grouped[name].push(row);
        }
      });

      if (applyConfigFromExcel && Object.keys(grouped).length > 0) {
        const hasTimerSection = !!(grouped["Accuracy of Irradiation Time"]?.length);
        setHasTimer(hasTimerSection);
        setShowTimerModal(false);
        if (serviceId) {
          localStorage.setItem(`radiography-mobile-ht-timer-${serviceId}`, String(hasTimerSection));
        try { await saveTimerPreference(serviceId, hasTimerSection); } catch (e) { console.error("Failed to persist timer preference:", e); }
        }
      }

      if (grouped["Congruence of Radiation"]?.length) {
        const data = grouped["Congruence of Radiation"];
        const techniqueRows: any[] = [];
        const congruenceRows: any[] = [];
        data.forEach((r) => {
          const f = (r["Field Name"] ?? "").trim();
          const v = (r["Value"] ?? "").trim();
          const ri = parseInt(r["Row Index"] ?? "0", 10);
          if (f === "TechniqueFactors_FCD" || f === "TechniqueFactors_kV" || f === "TechniqueFactors_mAs") {
            if (!techniqueRows[0]) techniqueRows[0] = { fcd: "100", kv: "80", mas: "10" };
            if (f === "TechniqueFactors_FCD") techniqueRows[0].fcd = v;
            if (f === "TechniqueFactors_kV") techniqueRows[0].kv = v;
            if (f === "TechniqueFactors_mAs") techniqueRows[0].mas = v;
          }
          if (f.startsWith("CongruenceMeasurement_")) {
            while (congruenceRows.length <= ri) congruenceRows.push({ dimension: "", observedShift: "", edgeShift: "", percentFED: "", tolerance: "2", remark: "" as "Pass" | "Fail" | "" });
            const key = f.replace("CongruenceMeasurement_", "");
            if (key === "Dimension") congruenceRows[ri].dimension = v;
            else if (key === "ObservedShift") congruenceRows[ri].observedShift = v;
            else if (key === "EdgeShift") congruenceRows[ri].edgeShift = v;
            else if (key === "PercentFED") congruenceRows[ri].percentFED = v;
            else if (key === "Tolerance") congruenceRows[ri].tolerance = v;
          }
        });
        setCsvDataForComponents((prev) => ({ ...prev, congruenceOfRadiation: { techniqueRows: techniqueRows.length ? techniqueRows : [{ fcd: "100", kv: "80", mas: "10" }], congruenceRows: congruenceRows.length ? congruenceRows : [] } }));
      }

      if (grouped["Central Beam Alignment"]?.length) {
        const data = grouped["Central Beam Alignment"];
        let fcd = "100", kv = "80", mAs = "10", observedTilt = "0.5", tiltOperator = "<=", toleranceValue = "1.5", toleranceOperator = "=";
        data.forEach((r) => {
          const f = (r["Field Name"] ?? "").trim();
          const v = (r["Value"] ?? "").trim();
          if (f === "TechniqueFactors_FCD") fcd = v;
          if (f === "TechniqueFactors_kV") kv = v;
          if (f === "TechniqueFactors_mAs") mAs = v;
          if (f === "ObservedTilt_Value") observedTilt = v;
          if (f === "ObservedTilt_Operator") tiltOperator = v;
          if (f === "Tolerance_Value") toleranceValue = v;
          if (f === "Tolerance_Operator") toleranceOperator = v;
        });
        setCsvDataForComponents((prev) => ({ ...prev, centralBeamAlignment: { techniqueFactors: { fcd, kv, mAs }, observedTilt: { value: observedTilt, operator: tiltOperator }, tolerance: { value: toleranceValue, operator: toleranceOperator } } }));
      }

      if (grouped["Effective Focal Spot"]?.length) {
        const data = grouped["Effective Focal Spot"];
        const focalSpots: any[] = [];
        let fcd = "60";
        data.forEach((r) => {
          const f = (r["Field Name"] ?? "").trim();
          const v = (r["Value"] ?? "").trim();
          const ri = parseInt(r["Row Index"] ?? "0", 10);
          if (f === "FCD") fcd = v;
          if (f.startsWith("FocalSpot_")) {
            while (focalSpots.length <= ri) focalSpots.push({ focusType: "", statedWidth: "", statedHeight: "", measuredWidth: "", measuredHeight: "" });
            const key = f.replace("FocalSpot_", "");
            if (key === "FocusType") focalSpots[ri].focusType = v;
            else if (key === "StatedWidth") focalSpots[ri].statedWidth = v;
            else if (key === "StatedHeight") focalSpots[ri].statedHeight = v;
                else if (key === "StatedNominal") focalSpots[ri].statedNominal = v;
            else if (key === "MeasuredWidth") focalSpots[ri].measuredWidth = v;
            else if (key === "MeasuredHeight") focalSpots[ri].measuredHeight = v;
                else if (key === "MeasuredNominal") focalSpots[ri].measuredNominal = v;
          }
        });
        setCsvDataForComponents((prev) => ({ ...prev, effectiveFocalSpot: { fcd, focalSpots: focalSpots.length ? focalSpots : [] } }));
      }

      if (grouped["Accuracy of Irradiation Time"]?.length) {
        const data = grouped["Accuracy of Irradiation Time"];
        let fcd = "100", kv = "80", ma = "100", tolOp = "<=", tolVal = "5";
        const times: any[] = [];
        data.forEach((r) => {
          const f = (r["Field Name"] ?? "").trim();
          const v = (r["Value"] ?? "").trim();
          const ri = parseInt(r["Row Index"] ?? "0", 10);
          if (f === "TestConditions_FCD") fcd = v;
          if (f === "TestConditions_kV") kv = v;
          if (f === "TestConditions_ma") ma = v;
          if (f === "Tolerance_Operator") tolOp = v;
          if (f === "Tolerance_Value") tolVal = v;
          if (f === "IrradiationTime_SetTime") {
            while (times.length <= ri) times.push({ setTime: "", measuredTime: "" });
            times[ri].setTime = v;
          } else if (f === "IrradiationTime_MeasuredTime") {
            while (times.length <= ri) times.push({ setTime: "", measuredTime: "" });
            times[ri].measuredTime = v;
          }
        });
        setCsvDataForComponents((prev) => ({ ...prev, accuracyOfIrradiationTime: { testConditions: { fcd, kv, ma }, irradiationTimes: times.filter((t) => t.setTime || t.measuredTime), tolerance: { operator: tolOp, value: tolVal } } }));
      }

      if (grouped["Total Filtration"]?.length) {
        const data = grouped["Total Filtration"];
        const ma: string[] = [];
        const meas: any[] = [];
        const tol: Record<string, string> = {};
        const total: Record<string, string> = {};
        data.forEach((r) => {
          const key = (r["Field Name"] ?? "").trim();
          const val = (r["Value"] ?? "").trim();
          const ri = parseInt(r["Row Index"] ?? "0", 10);
          if (key === "MeasHeader" && val && !ma.includes(val)) ma.push(val);
          else if (key === "Measurement_AppliedKvp" || key === "Measurement_appliedKvp") {
            while (meas.length <= ri) {
              meas.push({ appliedKvp: "", measuredValues: [], averageKvp: "", remarks: "-" as KvpRemark });
            }
            meas[ri].appliedKvp = val;
          } else if (key.startsWith("Measurement_Meas")) {
            const m = key.match(/^Measurement_Meas(\d+)$/i);
            if (m) {
              while (meas.length <= ri) {
                meas.push({ appliedKvp: "", measuredValues: [], averageKvp: "", remarks: "-" as KvpRemark });
              }
              const mIdx = parseInt(m[1], 10) - 1;
              while (meas[ri].measuredValues.length <= mIdx) meas[ri].measuredValues.push("");
              meas[ri].measuredValues[mIdx] = val;
            }
          } else if (key === "Measurement_AverageKvp") {
            while (meas.length <= ri) {
              meas.push({ appliedKvp: "", measuredValues: [], averageKvp: "", remarks: "-" as KvpRemark });
            }
            meas[ri].averageKvp = val;
          } else if (key === "Measurement_remarks" || key === "Measurement_remark") {
            while (meas.length <= ri) {
              meas.push({ appliedKvp: "", measuredValues: [], averageKvp: "", remarks: "-" as KvpRemark });
            }
            meas[ri].remarks = normalizeKvpStationRemark(val);
          } else if (key.startsWith("Tolerance_")) {
            tol[key.split("_")[1] || ""] = val;
          } else if (key.startsWith("TotalFiltration_")) {
            total[key.split("_")[1] || ""] = val;
          }
        });
        meas.forEach((m) => {
          if (!String(m.averageKvp || "").trim()) {
            const nums: number[] = (m.measuredValues || [])
              .filter((v: string) => String(v || "").trim() !== "" && !isNaN(Number(v)))
              .map((v: string) => Number(v));
            if (nums.length > 0) {
              m.averageKvp = (nums.reduce((sum: number, n: number) => sum + n, 0) / nums.length).toFixed(2);
            }
          }
        });
        const tfPayload = {
          mAStations: ma.length ? ma : ["50 mA", "100 mA"],
          measurements: meas.filter(
            (m) => m.appliedKvp || (m.measuredValues || []).some((v: string) => String(v || "").trim() !== ""),
          ),
          tolerance: {
            sign: tol.Sign || tol.sign || "±",
            value: tol.Value || tol.value || "5.0",
          },
          totalFiltration: {
            measured: total.Measured || total.measured || "",
            required: total.Required || total.required || "",
            atKvp: total.AtKvp || total.atKvp || "",
            appliedKV: total.AtKvp || total.atKvp || "",
          },
        };
        setCsvDataForComponents((prev) => ({
          ...prev,
          totalFiltration: tfPayload,
          totalFilteration: tfPayload,
        }));
      }

      if (grouped["Linearity of mA Loading"]?.length || grouped["Linearity of mAs Loading Stations"]?.length || grouped["Linearity of mAs Loading"]?.length) {
        const data = grouped["Linearity of mA Loading"] ?? grouped["Linearity of mAs Loading Stations"] ?? grouped["Linearity of mAs Loading"] ?? [];
        let table1Fcd = "100", table1Kv = "80", table1Time = "", tolerance = "0.1", toleranceOperator = "<";
        const measHeaders: string[] = [];
        const table2Rows: any[] = [];
        data.forEach((r) => {
          const f = (r["Field Name"] ?? "").trim();
          const v = (r["Value"] ?? "").trim();
          const ri = parseInt(r["Row Index"] ?? "0", 10);
          if (f === "Table1_FCD") table1Fcd = v;
          if (f === "Table1_kV") table1Kv = v;
          if (f === "Table1_Time" || f === "Table1_Timer") table1Time = v;
          if (f === "Tolerance") tolerance = v;
          if (f === "ToleranceOperator") toleranceOperator = v;
          if (f === "MeasHeader" && v && !measHeaders.includes(v)) measHeaders.push(v);
          if (f === "Table2_mAsApplied" || f === "Table2_mAApplied" || f === "Table2_ma") {
            while (table2Rows.length <= ri) table2Rows.push({ mAsApplied: "", meas: [] });
            table2Rows[ri].mAsApplied = v;
          } else if (f.startsWith("Table2_Meas") && table2Rows[ri]) {
            const idx = parseInt(f.replace("Table2_Meas", ""), 10) - 1;
            if (!isNaN(idx)) {
              while (table2Rows[ri].meas.length <= idx) table2Rows[ri].meas.push("");
              table2Rows[ri].meas[idx] = v;
            }
          }
        });
        const linearityData = { table1: { fcd: table1Fcd, kv: table1Kv, time: table1Time }, tolerance, toleranceOperator, measHeaders: measHeaders.length ? measHeaders : ["Meas 1", "Meas 2", "Meas 3"], table2Rows: table2Rows.filter((row) => row.mAsApplied || row.meas.some((m: string) => m)) };
        setCsvDataForComponents((prev) => ({ ...prev, linearityOfMaLoading: linearityData, linearityOfMasLoading: linearityData }));
      }

      if (grouped["Output Consistency"]?.length) {
        const data = grouped["Output Consistency"];
        let ffd = "100", tolOp = "<=", tolVal = "0.05";
        const outputRows: any[] = [];
        const importHeaders: string[] = [];
        let maxCols = 0;
        data.forEach((r) => {
          const f = (r["Field Name"] ?? "").trim();
          const v = (r["Value"] ?? "").trim();
          const ri = parseInt(r["Row Index"] ?? "0", 10);
          if (f === "FFD") ffd = v;
          if (f === "Tolerance_Operator") tolOp = v;
          if (f === "Tolerance_Value") tolVal = v;
          if (f === "MeasHeader" && v && !importHeaders.includes(v)) importHeaders.push(v);
          if (f === "MeasColumnLabels") {
            v.split(",").map((s: string) => s.trim()).filter(Boolean).forEach((label: any) => {
              if (!importHeaders.includes(label)) importHeaders.push(label);
            });
          }
          if (f === "OutputRow_kV") {
            while (outputRows.length <= ri) outputRows.push({ kv: "", mAs: "", meas: [], avg: "", cv: "" });
            outputRows[ri].kv = v;
          } else if (f === "OutputRow_mAs" && outputRows[ri]) outputRows[ri].mAs = v;
          else if (f.startsWith("OutputRow_Meas") && outputRows[ri]) {
            const idx = parseInt(f.replace("OutputRow_Meas", ""), 10) - 1;
            if (!isNaN(idx)) {
              while (outputRows[ri].meas.length <= idx) outputRows[ri].meas.push("");
              outputRows[ri].meas[idx] = v;
              maxCols = Math.max(maxCols, idx + 1);
            }
          } else if (f === "OutputRow_Avg" && outputRows[ri]) outputRows[ri].avg = v;
          else if (f === "OutputRow_CV" && outputRows[ri]) outputRows[ri].cv = v;
        });
        const resolvedHeaders = importHeaders.length > 0
          ? importHeaders
          : Array.from({ length: maxCols || 5 }, (_, i) => `Meas ${i + 1}`);
        setCsvDataForComponents((prev) => ({
          ...prev,
          consistencyOfRadiationOutput: {
            ffd,
            tolerance: { operator: tolOp, value: tolVal },
            headers: resolvedHeaders,
            outputRows: outputRows.filter((row) => row.kv || row.mAs || row.meas.some((m: string) => m)),
          },
        }));
      }

      if (grouped["Radiation Leakage Level"]?.length) {
        const data = grouped["Radiation Leakage Level"];
        const settings = { fcd: "100", kv: "", ma: "", time: "" };
        let workload = "", toleranceValue = "1", toleranceOperator = "<=";
        const leakageMeasurements: any[] = [];
        data.forEach((r) => {
          const f = (r["Field Name"] ?? "").trim();
          const v = (r["Value"] ?? "").trim();
          const ri = parseInt(r["Row Index"] ?? "0", 10);
          if (f === "Settings_FCD") settings.fcd = v;
          if (f === "Settings_kV") settings.kv = v;
          if (f === "Settings_ma") settings.ma = v;
          if (f === "Settings_Time") settings.time = v;
          if (f === "Workload") workload = v;
          if (f === "ToleranceValue") toleranceValue = v;
          if (f === "ToleranceOperator") toleranceOperator = normalizeCsvComparisonOperator(v);
          if (f === "LeakageMeasurement_Location") {
            while (leakageMeasurements.length <= ri) leakageMeasurements.push({ location: "", left: "", right: "", front: "", back: "", top: "" });
            leakageMeasurements[ri].location = v;
          } else if (f.startsWith("LeakageMeasurement_") && leakageMeasurements[ri]) {
            const key = f.replace("LeakageMeasurement_", "").toLowerCase();
            if (key === "left") leakageMeasurements[ri].left = v;
            else if (key === "right") leakageMeasurements[ri].right = v;
            else if (key === "front") leakageMeasurements[ri].front = v;
            else if (key === "back") leakageMeasurements[ri].back = v;
            else if (key === "top") leakageMeasurements[ri].top = v;
          }
        });
        setCsvDataForComponents((prev) => ({ ...prev, radiationLeakageLevel: { settings, workload, toleranceValue, toleranceOperator, leakageMeasurements: leakageMeasurements.filter((m) => m.location || m.left || m.right) } }));
      }

      if (grouped["Radiation Protection Survey"]?.length) {
        const data = grouped["Radiation Protection Survey"];
        let surveyDate = "", hasValidCalibration = "", appliedCurrent = "100", appliedVoltage = "80", exposureTime = "1.0", workload = "500";
        const locations: any[] = [];
        data.forEach((r) => {
          const f = (r["Field Name"] ?? "").trim();
          const v = (r["Value"] ?? "").trim();
          const ri = parseInt(r["Row Index"] ?? "0", 10);
          if (f === "SurveyDate") surveyDate = v;
          if (f === "HasValidCalibration") hasValidCalibration = v;
          if (f === "AppliedCurrent") appliedCurrent = v;
          if (f === "AppliedVoltage") appliedVoltage = v;
          if (f === "ExposureTime") exposureTime = v;
          if (f === "Workload") workload = v;
          if (f === "Location_Location") {
            while (locations.length <= ri) locations.push({ location: "", mRPerHr: "", category: "" });
            locations[ri].location = v;
          } else if (f === "Location_mRPerHr" && locations[ri]) locations[ri].mRPerHr = v;
          else if (f === "Location_Category" && locations[ri]) locations[ri].category = v;
        });
        setCsvDataForComponents((prev) => ({ ...prev, radiationProtectionSurvey: { surveyDate, hasValidCalibration, appliedCurrent, appliedVoltage, exposureTime, workload, locations: locations.filter((l) => l.location || l.mRPerHr) } }));
      }

      const count = Object.keys(grouped).length;
      if (count > 0) {
        setCsvDataVersion((v) => v + 1);
        toast.success(`CSV/Excel data loaded. ${count} section(s) filled. Please review and save.`);
        setTimeout(() => setRefreshKey(Date.now()), 50);
      } else {
        toast.error("No test data found in file. Check template format.");
      }
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message ?? "Failed to process file");
    } finally {
      setCsvUploading(false);
    }
  };

  const handleCSVUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isExcel = /\.(xlsx|xls)$/i.test(file.name);
    const isCSV = /\.csv$/i.test(file.name);
    if (!isExcel && !isCSV) {
      toast.error("Please upload a CSV or Excel file (.csv, .xlsx, .xls)");
      return;
    }
    if (isExcel) {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        try {
          const ab = ev.target?.result as ArrayBuffer;
          const wb = XLSX.read(ab, { type: "array" });
          const csvData = parseWorkbookToRows(wb);
          await processCSVData(csvData);
        } catch (err: any) {
          toast.error(err?.message ?? "Failed to read Excel file");
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        try {
          const text = ev.target?.result as string;
          let rows: any[];
          if (isCArmMobileHTFormat(text)) {
            rows = parseHorizontalMobileHTTemplate(parseTextToRows(text));
          } else if (/TEST\s*:/i.test(text)) {
            rows = parseHorizontalMobileHTTemplate(parseTextToRows(text));
          } else {
            const tableRows = parseTableCSVToRows(text);
            const horizontalRows = text.includes("Field Name") ? parseCSV(text) : [];
            rows = tableRows.length > 0 ? (horizontalRows.length > 0 ? [...tableRows, ...horizontalRows] : tableRows) : horizontalRows;
          }
          await processCSVData(rows);
        } catch (err: any) {
          toast.error(err?.message ?? "Failed to read CSV file");
        }
      };
      reader.readAsText(file);
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  useEffect(() => {
    const fetchAndProcess = async () => {
      const urls = resolvePrefillSpreadsheetUrls(csvFileUrl, csvFileUrls);
      if (!urls.length) {
        setAwaitingExcelConfig(false);
        return;
      }

      const looksLikeMobileHTData = (rows: any[]) =>
        Array.isArray(rows) &&
        rows.length > 0 &&
        rows.some((r) => String(r?.["Test Name"] ?? "").trim());

      try {
        setCsvUploading(true);
        toast.loading("Loading spreadsheet data from file...", { id: "csv-loading" });

        for (const url of urls) {
          try {
            let csvData: any[] = [];
            if (isExcelFileUrl(url)) {
              const res = await proxyFile(url);
              const ab = await (res.data as Blob).arrayBuffer();
              const wb = XLSX.read(ab, { type: "array" });
              csvData = parseWorkbookToRows(wb);
            } else {
              const res = await proxyFile(url);
              const text = await (res.data as Blob).text();
              if (isCArmMobileHTFormat(text)) {
                csvData = parseHorizontalMobileHTTemplate(parseTextToRows(text));
              } else {
                const tableRows = parseTableCSVToRows(text);
                const horizontalRows = parseCSV(text);
                csvData = tableRows.length > 0 ? (horizontalRows.length > 0 ? [...tableRows, ...horizontalRows] : tableRows) : horizontalRows;
              }
            }
            if (!looksLikeMobileHTData(csvData)) {
              console.warn("Radiography Mobile HT: Prefill URL did not match expected format:", url);
              continue;
            }
            await processCSVData(csvData, true);
            toast.success("File data loaded and filled.", { id: "csv-loading" });
            setAwaitingExcelConfig(false);
            return;
          } catch (urlErr) {
            console.warn("Radiography Mobile HT: Prefill URL failed, trying next if any:", url, urlErr);
          }
        }

        console.warn("QA Raw spreadsheet format not matched; opening empty report for manual creation.");
        toast.dismiss("csv-loading");
        setShowTimerModal(true);
        setAwaitingExcelConfig(false);
      } catch (err: any) {
        console.warn("QA Raw spreadsheet format not matched; opening empty report for manual creation.", err);
        toast.dismiss("csv-loading");
        setShowTimerModal(true);
        setAwaitingExcelConfig(false);
      } finally {
        setCsvUploading(false);
      }
    };
    fetchAndProcess();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [csvFileUrl, csvFileUrls]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  // Check which test tables are not saved; returns list of display names (mirrors RadiographyFixed).
  const getUnsavedTestNames = async (): Promise<string[]> => {
    const isSaved = (raw: any): boolean => {
      if (raw == null) return false;
      if (typeof raw !== "object") return false;
      if (raw.success && raw.data != null) return true;
      if (raw.data && typeof raw.data === "object" && (raw.data as any)._id) return true;
      const data = raw.data !== undefined ? raw.data : raw;
      if (data == null || typeof data !== "object") return false;
      if ((data as any)._id) return true;
      if ((data as any).data && (data as any).data._id) return true;
      if (Array.isArray((data as any).table2) && (data as any).table2.length > 0) return true;
      if (Array.isArray((data as any).measurements) && (data as any).measurements.length > 0) return true;
      if ((data as any).totalFiltration != null && typeof (data as any).totalFiltration === "object") return true;
      return false;
    };
    const checks: { name: string; check: () => Promise<boolean> }[] = [
      { name: "Congruence of radiation & Optical Field", check: async () => { try { return isSaved(await getCongruenceByServiceIdForRadiographyMobileHT(serviceId)); } catch { return false; } } },
      { name: "Central Beam Alignment", check: async () => { try { return isSaved(await getCentralBeamAlignmentByServiceIdForRadiographyMobileHT(serviceId)); } catch { return false; } } },
      { name: "Effective Focal Spot Measurement", check: async () => { try { return isSaved(await getEffectiveFocalSpotByServiceIdForRadiographyMobileHT(serviceId)); } catch { return false; } } },
      {
        name: "Accuracy Of Operating Potential & Total Filtration",
        check: async () => {
          try {
            const res = await getTotalFiltrationByServiceIdForRadiographyMobileHT(serviceId);
            return isSaved(res);
          } catch {
            return false;
          }
        },
      },
      { name: "Linearity (mA/mAs Loading)", check: async () => { try { return isSaved(await getLinearityOfMasLoadingStationsByServiceIdForRadiographyMobileHT(serviceId)); } catch { return false; } } },
      { name: "Output Consistency", check: async () => { try { return isSaved(await getOutputConsistencyByServiceIdForRadiographyMobileHT(serviceId)); } catch { return false; } } },
      { name: "Tube Housing Leakage", check: async () => { try { return isSaved(await getRadiationLeakageLevelByServiceIdForRadiographyMobileHT(serviceId)); } catch { return false; } } },
      { name: "Details Of Radiation Protection Survey", check: async () => { try { return isSaved(await getRadiationProtectionSurveyByServiceIdForRadiographyMobileHT(serviceId)); } catch { return false; } } },
    ];
    if (hasTimer === true) {
      checks.push({
        name: "Accuracy Of Irradiation Time",
        check: async () => { try { return isSaved(await getAccuracyOfIrradiationTimeByServiceIdForRadiographyMobileHT(serviceId)); } catch { return false; } },
      });
    }
    const results = await Promise.all(checks.map(async (c) => ({ name: c.name, saved: await c.check() })));
    return results.filter((r) => !r.saved).map((r) => r.name);
  };

  // Export saved data to Excel (mirrors RadiographyFixed).
  const handleExportToExcel = async () => {
    if (!serviceId) {
      toast.error("Service ID is missing");
      return;
    }
    try {
      toast.loading("Exporting data to Excel...", { id: "export-excel" });
      setIsExporting(true);

      const registeredData = exportRegistry?.collect() ?? {};
      const exportData: Record<string, unknown> = {
        congruence: registeredData.congruence ?? csvDataForComponents.congruenceOfRadiation,
        centralBeamAlignment: registeredData.centralBeamAlignment ?? csvDataForComponents.centralBeamAlignment,
        effectiveFocalSpot: registeredData.effectiveFocalSpot ?? csvDataForComponents.effectiveFocalSpot,
        accuracyOfIrradiationTime: registeredData.accuracyOfIrradiationTime ?? csvDataForComponents.accuracyOfIrradiationTime,
        accuracyOfOperatingPotential: registeredData.accuracyOfOperatingPotential,
        totalFiltration: registeredData.totalFiltration ?? csvDataForComponents.totalFiltration ?? csvDataForComponents.totalFilteration,
        linearityOfMaLoading: registeredData.linearityOfMaLoading ?? csvDataForComponents.linearityOfMaLoading ?? csvDataForComponents.linearityOfMasLoading,
        outputConsistency: registeredData.outputConsistency ?? csvDataForComponents.consistencyOfRadiationOutput,
        radiationLeakageLevel: registeredData.radiationLeakageLevel ?? csvDataForComponents.radiationLeakageLevel,
        radiationProtectionSurvey: registeredData.radiationProtectionSurvey ?? csvDataForComponents.radiationProtectionSurvey,
      };

      try {
        const headerRes = await getReportHeaderForRadiographyMobileHT(serviceId);
        if (headerRes?.data || headerRes?.exists) {
          exportData.reportHeader = { ...headerRes, data: { ...(headerRes?.data || headerRes || {}), ...formData }, exists: true };
        }
      } catch (err) {
        console.log("Radiography Mobile HT report header not found or error:", err);
        exportData.reportHeader = { data: { ...formData }, exists: true };
      }

      try {
        const res = await getAccuracyOfIrradiationTimeByServiceIdForRadiographyMobileHT(serviceId);
        if (!exportData.accuracyOfIrradiationTime && res) exportData.accuracyOfIrradiationTime = res;
      } catch (err) {
        console.log("Accuracy of Irradiation Time not found or error:", err);
      }
      try {
        const res = await getAccuracyOfOperatingPotentialByServiceIdForRadiographyMobileHT(serviceId);
        if (!exportData.accuracyOfOperatingPotential && res) exportData.accuracyOfOperatingPotential = res;
      } catch (err) {
        console.log("Accuracy of Operating Potential not found or error:", err);
      }
      try {
        const res = await getTotalFiltrationByServiceIdForRadiographyMobileHT(serviceId);
        if (res && (res.data || res.totalFiltration || res.measurements)) {
          if (!exportData.totalFiltration) exportData.totalFiltration = res;
        }
      } catch (err) {
        console.log("Total Filtration not found or error:", err);
      }
      try {
        const res = await getCentralBeamAlignmentByServiceIdForRadiographyMobileHT(serviceId);
        if (!exportData.centralBeamAlignment && res) exportData.centralBeamAlignment = res;
      } catch (err) {
        console.log("Central Beam Alignment not found or error:", err);
      }
      try {
        const res = await getCongruenceByServiceIdForRadiographyMobileHT(serviceId);
        if (!exportData.congruence && res) exportData.congruence = res;
      } catch (err) {
        console.log("Congruence of Radiation not found or error:", err);
      }
      try {
        const res = await getEffectiveFocalSpotByServiceIdForRadiographyMobileHT(serviceId);
        if (!exportData.effectiveFocalSpot && res) exportData.effectiveFocalSpot = res;
      } catch (err) {
        console.log("Effective Focal Spot not found or error:", err);
      }
      try {
        const res = await getLinearityOfMasLoadingStationsByServiceIdForRadiographyMobileHT(serviceId);
        if (!exportData.linearityOfMaLoading && res) exportData.linearityOfMaLoading = res;
      } catch (err) {
        console.log("Linearity of mAs Loading not found or error:", err);
      }
      try {
        const res = await getOutputConsistencyByServiceIdForRadiographyMobileHT(serviceId);
        if (!exportData.outputConsistency && res) exportData.outputConsistency = res;
      } catch (err) {
        console.log("Output Consistency not found or error:", err);
      }
      try {
        const res = await getRadiationLeakageLevelByServiceIdForRadiographyMobileHT(serviceId);
        if (!exportData.radiationLeakageLevel && res) exportData.radiationLeakageLevel = res;
      } catch (err) {
        console.log("Radiation Leakage Level not found or error:", err);
      }
      try {
        const res = await getRadiationProtectionSurveyByServiceIdForRadiographyMobileHT(serviceId);
        if (!exportData.radiationProtectionSurvey && res) exportData.radiationProtectionSurvey = res;
      } catch (err) {
        console.log("Radiation Protection Survey not found or error:", err);
      }

      if (!Object.keys(exportData).filter((key) => key !== "reportHeader").some((key) => exportData[key] != null)) {
        toast.error("No data found to export. Enter test data on this page or save test data first.", { id: "export-excel" });
        return;
      }
      const wb = createRadiographyMobileHTUploadableExcel(exportData as RadiographyMobileHTExportData);
      const timestamp = new Date().toISOString().split("T")[0];
      const filename = `Radiography_Mobile_HT_Test_Data_${timestamp}.xlsx`;
      XLSX.writeFile(wb, filename);
      toast.success("Data exported successfully!", { id: "export-excel" });
    } catch (error: any) {
      console.error("Error exporting to Excel:", error);
      toast.error("Failed to export data: " + (error.message || "Unknown error"), { id: "export-excel" });
    } finally {
      setIsExporting(false);
    }
  };

  // In RadioFluro.tsx - handleSaveHeader function (with validation: save header only after all test tables are saved)
  const handleSaveHeader = async () => {
    setSaving(true);
    setSaveSuccess(false);
    setSaveError(null);

    try {
      if (minIssueDate && formData.issueDate && formData.issueDate < minIssueDate) {
        toast.error("Issue date must be equal to or greater than the QA test submitted date.");
        setSaving(false);
        return;
      }
      const unsaved = await getUnsavedTestNames();
      if (unsaved.length > 0) {
        const message =
          unsaved.length === 1
            ? `${unsaved[0]} table is not saved. Please fill and save this test table before saving the report header.`
            : `You must fill and save all test tables before saving the report header. Missing: ${unsaved.join(", ")}.`;
        setSaveError(message);
        toast.error(message, { duration: 5000 });
        setSaving(false);
        return;
      }

      const payload = {
        ...formData,
        rpid: formData.rpId,
        rpID: formData.rpId,
        RPId: formData.rpId,
        RPID: formData.rpId,
        toolsUsed: tools.map((t) => ({
          tool: t.certificate || null,
          SrNo: t.SrNo,
          nomenclature: t.nomenclature,
          make: t.make,
          model: t.model,
          range: t.range,
          calibrationCertificateNo: t.calibrationCertificateNo,
          calibrationValidTill: t.calibrationValidTill,
          certificate: t.certificate,
          uncertainity: t.uncertainity,
        })),
        notes: notes.length > 0 ? notes.map((note, index) => ({
          slNo: `5.${index + 1}`,
          text: note,
        })) : [
          { slNo: "5.1", text: "The Test Report relates only to the above item only." },
          {
            slNo: "5.2",
            text: "Publication or reproduction of this Certificate in any form other than by complete set of the whole report & in the language written, is not permitted without the written consent of ABPL.",
          },
          { slNo: "5.3", text: "Corrections/erasing invalidates the Test Report." },
          {
            slNo: "5.4",
            text: "Referred standard for Testing: AERB Test Protocol 2016 - AERB/RF-MED/SC-3 (Rev. 2) Quality Assurance Formats.",
          },
          { slNo: "5.5", text: "Any error in this Report should be brought to our knowledge within 30 days from the date of this report." },
          { slNo: "5.6", text: "Results reported are valid at the time of and under the stated conditions of measurements." },
          { slNo: "5.7", text: "Name, Address & Contact detail is provided by Customer." },
        ],
      };

      await saveReportHeaderForRadiographyMobileHT(serviceId, payload);
      await pdfSave.saveReportPdfAfterHeader();
      toast.success("Report header saved successfully");
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 4000);
    } catch (err: any) {
      setSaveError(err?.response?.data?.message || "Failed to save report header");
    } finally {
      setSaving(false);
    }
  };

  // MODAL POPUP — only when not coming from Excel URL (csvFileUrl)
  if (showTimerModal && hasTimer === null && serviceId) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50">
        <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md mx-4 transform scale-105 animate-in fade-in duration-300">
          <h3 className="text-2xl font-bold text-gray-800 mb-4">Timer Test Availability</h3>
          <p className="text-gray-600 mb-8">
            Does this Radiography (Mobile) with HT unit have a selectable <strong>Irradiation Time (Timer)</strong> setting?
          </p>
          <div className="flex gap-4 justify-center">
            <button
              onClick={() => handleTimerChoice(true)}
              className="px-8 py-3 bg-green-600 text-white font-bold rounded-lg hover:bg-green-700 transition transform hover:scale-105"
            >
              Yes, Has Timer
            </button>
            <button
              onClick={() => handleTimerChoice(false)}
              className="px-8 py-3 bg-red-600 text-white font-bold rounded-lg hover:bg-red-700 transition transform hover:scale-105"
            >
              No Timer
            </button>
          </div>

        </div>
      </div>
    );
  }

  // When Excel is loading from URL, show loading until timer config is inferred (or soft-fail clears awaitingExcelConfig)
  if (awaitingExcelConfig && hasTimer === null) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-xl font-medium text-gray-700">
          Loading Excel data and configuring report...
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-xl font-medium text-gray-700">Loading report form...</div>
      </div>
    );
  }

  if (!details) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center text-red-600">
        Failed to load service details. Please try again.
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto bg-white shadow-lg rounded-xl p-8 mt-8">

      <ReportPdfCaptureHost
        active={pdfSave.pdfCaptureActive}
        serviceId={serviceId}
        refreshKey={pdfSave.reportPreviewRefreshKey}
        autoSavePdfToken={pdfSave.autoSavePdfToken}
        onReportLoaded={pdfSave.onReportLoaded}
        onPdfSaveComplete={pdfSave.onPdfSaveComplete}
        ViewComponent={ViewServiceReportRadiographyMobileHT}
        saveReportPdf={saveReportPdfForRadiographyMobileHT}
        pdfFilenamePrefix="RadiographyMobileHT"
      />
      <h1 className="text-3xl font-bold text-center text-gray-800 mb-8">
        Generate Radiography (Mobile) with HT QA Test Report
      </h1>

      {/* Excel Actions */}
      <div className="flex flex-wrap gap-4 justify-center mb-8">
        <div className="relative">
          <input
            ref={fileInputRef}
            type="file"
            id="excel-upload-radiography-mobile-ht"
            accept=".xlsx,.xls,.csv"
            onChange={handleCSVUpload}
            className="hidden"
            disabled={csvUploading}
          />
          <button
            type="button"
            onClick={() => document.getElementById("excel-upload-radiography-mobile-ht")?.click()}
            className="px-6 py-2 bg-teal-600 text-white font-semibold rounded-lg hover:bg-teal-700 transition shadow"
          >
            {csvUploading ? "Uploading..." : "Import Excel Data"}
          </button>
        </div>
        <button
          type="button"
          onClick={handleExportToExcel}
          disabled={isExporting || csvUploading}
          className={`px-6 py-2 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 transition shadow ${(isExporting || csvUploading) ? "opacity-50 cursor-not-allowed" : ""}`}
        >
          {isExporting ? "Exporting..." : "Export Excel"}
        </button>
      </div>

      {/* Customer Info */}
      <section className="mb-10 bg-gray-50 p-6 rounded-lg">
        <h2 className="text-xl font-semibold text-blue-700 mb-4">1. Name and Address of Customer</h2>
        <div className="grid md:grid-cols-2 gap-6">
          <div>
            <label className="block font-medium mb-1">Customer Name</label>
            <input
              type="text"
              name="customerName"
              value={formData.customerName}
              onChange={handleInputChange}
              readOnly
              className="w-full border rounded-md px-3 py-2 bg-gray-100"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Address</label>
            <input
              type="text"
              name="address"
              value={formData.address}
              onChange={handleInputChange}
              readOnly
              className="w-full border rounded-md px-3 py-2 bg-gray-100"
            />
          </div>
        </div>
      </section>

      {/* Reference */}
      <section className="mb-10 bg-gray-50 p-6 rounded-lg">
        <h2 className="text-xl font-semibold text-blue-700 mb-4">2. Customer Reference</h2>
        <div className="grid md:grid-cols-2 gap-6">
          <div>
            <label className="block font-medium mb-1">2.1 SRF Number</label>
            <input type="text" value={formData.srfNumber} readOnly className="w-full border rounded-md px-3 py-2 bg-gray-100" />
          </div>
          <div>
            <label className="block font-medium mb-1">SRF Date</label>
            <input
              type="date" name="srfDate" value={formData.srfDate} readOnly className="w-full border rounded-md px-3 py-2 bg-gray-100"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">2.2 Test Report Number</label>
            <input
              type="text"
              name="testReportNumber"
              value={formData.testReportNumber}
              onChange={handleInputChange}
              className="w-full border rounded-md px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Issue Date</label>
            <input
              type="date"
              name="issueDate"
              value={formData.issueDate}
              min={minIssueDate || undefined}
              onChange={handleInputChange}
              className="w-full border rounded-md px-3 py-2"
              title={minIssueDate ? `Must be on or after QA test date (${minIssueDate})` : undefined}
            />
          </div>
        </div>
      </section>

      {/* Device Details */}
      <section className="mb-10 bg-gray-50 p-6 rounded-lg">
        <h2 className="text-xl font-semibold text-blue-700 mb-4">3. Details of Device Under Test</h2>
        <div className="grid md:grid-cols-3 gap-6">
          {[
            { label: "Nomenclature", name: "nomenclature", readOnly: true },
            { label: "Make", name: "make" },
            { label: "Model", name: "model" },
            { label: "Serial Number", name: "slNumber" },
            { label: "Category", name: "category" },
            { label: "Condition of Test Item", name: "condition" },
            { label: "Testing Procedure Number", name: "testingProcedureNumber" },
            { label: "No. of Pages", name: "pages" },
            { label: "Test Date", name: "testDate", type: "date", readOnly: true },
            { label: "Test Due Date", name: "testDueDate", type: "date", readOnly: true },
            { label: "Location", name: "location" },
            { label: "Temperature (°C)", name: "temperature", type: "number" },
            { label: "Humidity (%)", name: "humidity", type: "number" },
            { label: "RP Id", name: "rpId" },
          ].map((field) => (
            <div key={field.name}>
              <label className="block font-medium mb-1">{field.label}</label>
              <input
                type={field.type || "text"}
                name={field.name}
                value={(formData as any)[field.name]}
                onChange={handleInputChange}
                readOnly={field.readOnly}
                className={`w-full border rounded-md px-3 py-2 ${field.readOnly ? "bg-gray-100" : ""}`}
              />
            </div>
          ))}
        </div>
      </section>

      
            <section className="mb-8">
                <h2 className="text-lg font-semibold text-blue-700 mb-3">Authorized Signatory</h2>
                <div className="max-w-xl">
                    <AuthorizedSignatorySelect
                        value={formData.authorizedSignatory}
                        onChange={(selected) =>
                            setFormData((prev) => ({
                                ...prev,
                                authorizedSignatory: selected?._id || "",
                            }))
                        }
                    />
                </div>
            </section>

            <Standards standards={tools} />
      <Notes initialNotes={notes} onChange={setNotes} />

      {/* Save & View */}
      <div className="my-10 flex justify-end gap-6">
        {saveSuccess && (
          <div className="fixed top-4 right-4 bg-green-600 text-white px-6 py-3 rounded-lg shadow-lg z-50">
            Report Header Saved Successfully!
          </div>
        )}
        {saveError && (
          <div className="text-red-600 bg-red-50 px-4 py-3 rounded-lg border border-red-300">
            {saveError}
          </div>
        )}

        <button
          onClick={handleSaveHeader}
          disabled={saving}
          className={`px-8 py-3 rounded-lg font-bold text-white transition ${saving ? "bg-gray-500" : "bg-green-600 hover:bg-green-700"
            }`}
        >
          {saving ? "Saving..." : "Save Report Header"}
        </button>
        <button
          onClick={async () => {
            const unsaved = await getUnsavedTestNames();
            if (unsaved.length > 0) {
              const message =
                unsaved.length === 1
                  ? `${unsaved[0]} table is not saved. Please fill and save this test table before viewing the report.`
                  : `You must fill and save all test tables before viewing the report. Missing: ${unsaved.join(", ")}.`;
              toast.error(message, { duration: 5000 });
              return;
            }
            navigate(`/admin/orders/view-service-report-radiography-mobile-ht?serviceId=${serviceId}`);
          }}
          className="px-8 py-3 bg-blue-600 text-white font-bold rounded-lg hover:bg-blue-700 transition"
        >
          View Generated Report
        </button>
      </div>

      {/* QA TESTS - Now Conditional */}
      <div className="mt-12">
        <h2 className="text-2xl font-bold text-gray-800 mb-6">QA Tests</h2>
        {[
          {
            title: "Congruence of radiation & Optical Field",
            component: (
              <CongruenceOfRadiation
                key={`congruence-${refreshKey}`}
                serviceId={serviceId}
                initialData={csvDataForComponents.congruenceOfRadiation}
              />
            ),
          },
          { title: "Central Beam Alignment", component: <CentralBeamAlignment key={`central-${refreshKey}`} serviceId={serviceId} initialData={csvDataForComponents.centralBeamAlignment} /> },
          { title: "Effective Focal Spot Measurement", component: <EffectiveFocalSpot key={`focal-${refreshKey}`} serviceId={serviceId} initialData={csvDataForComponents.effectiveFocalSpot} /> },

          ...(hasTimer === true
            ? [
              {
                title: "Accuracy Of Irradiation Time",
                component: <AccuracyOfIrradiationTime key={`timer-${refreshKey}`} serviceId={serviceId} initialData={csvDataForComponents.accuracyOfIrradiationTime} csvDataVersion={csvDataVersion} />,
              },
            ]
            : []),

          { title: "Accuracy Of Operating Potential", component: <TotalFilteration serviceId={serviceId} initialData={csvDataForComponents.totalFiltration ?? csvDataForComponents.totalFilteration} csvDataVersion={csvDataVersion} /> },

          ...(hasTimer === true
            ? [
              {
                title: "Linearity Of mA Loading",
                component: <LinearityOfMaLoading key={`linearity-ma-${refreshKey}`} serviceId={serviceId} initialData={csvDataForComponents.linearityOfMaLoading} />,
              },
            ]
            : hasTimer === false
              ? [
                {
                  title: "Linearity Of mAs Loading",
                  component: <LinearityOfMasLoading key={`linearity-mas-${refreshKey}`} serviceId={serviceId} initialData={csvDataForComponents.linearityOfMasLoading} />,
                },
              ]
              : []),

          { title: "Output Consistency", component: <ConsistencyOfRadiationOutput key={`consistency-${refreshKey}`} serviceId={serviceId} initialData={csvDataForComponents.consistencyOfRadiationOutput} /> },

          { title: "Tube Housing Leakage", component: <RadiationLeakageLevel key={`leakage-${refreshKey}`} serviceId={serviceId} initialData={csvDataForComponents.radiationLeakageLevel} /> },
          {
            title: "Details Of Radiation Protection Survey of the Installation",
            component: <RadiationProtectionSurvey key={`survey-${refreshKey}`} serviceId={serviceId} initialData={csvDataForComponents.radiationProtectionSurvey} qaSubmittedDate={formData.testDate || qaTestDate || null} />,
          },
        ].map((item, i) => (
          <Disclosure key={i} defaultOpen={i === 0}>
            {({ open }) => (
              <>
                <Disclosure.Button className="w-full flex justify-between items-center px-6 py-4 text-left font-semibold text-gray-800 bg-gray-100 hover:bg-gray-200 rounded-lg mb-2 transition">
                  <span>{item.title}</span>
                  <ChevronDownIcon className={`w-6 h-6 transition-transform ${open ? "rotate-180" : ""}`} />
                </Disclosure.Button>
                <Disclosure.Panel className="border border-gray-300 rounded-b-lg p-6 bg-gray-50 mb-6">
                  {item.component}
                </Disclosure.Panel>
              </>
            )}
          </Disclosure>
        ))}
      </div>
    </div>
  );
};

const RadiographyMobileHT: React.FC<RadiographyMobileHTProps> = (props) => (
  <TestExportRegistryProvider>
    <RadiographyMobileHTContent {...props} />
  </TestExportRegistryProvider>
);

export default RadiographyMobileHT;


