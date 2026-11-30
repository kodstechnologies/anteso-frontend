// src/components/reports/TestTables/RadiographyFixed/MainTestTableForRadiographyFixed.tsx
import React from "react";
import { formatCentralBeamObservedTilt } from "../centralBeamTiltDisplay";
import {
  formatCoefficientOfLinearityMeasured,
  formatConsistencyOutputSpecified,
  formatEffectiveFocalSpotToleranceStr,
  getRadiationLeakageLevelParameterTitle,
  normalizePlusMinusSign,
  formatKvpAccuracyTolerance,
  displayNumeric,
} from "../shared/mainTestTableDisplay";
import { evaluateTotalFiltrationPassFail } from "./totalFiltrationPassFail";

interface MainTestTableProps {
  testData: any;
  hasTimer?: boolean;
  rows?: any[];
  isContinuation?: boolean;
}

/** Resolve Accuracy of Operating Potential tolerance consistently for summary & detailed tables. */
export const resolveOperatingPotentialTolerance = (testData: any): {
  sign: "+" | "-" | "±";
  value: string;
  type: string;
} => {
  const hasPrimaryRows =
    Array.isArray(testData?.accuracyOfOperatingPotential?.table2) &&
    testData.accuracyOfOperatingPotential.table2.length > 0;

  const primarySource = hasPrimaryRows
    ? testData?.accuracyOfOperatingPotential
    : testData?.totalFilteration;
  const secondarySource = hasPrimaryRows
    ? testData?.totalFilteration
    : testData?.accuracyOfOperatingPotential;

  const readTolerance = (src: any) => {
    const tol = src?.tolerance;
    const signRaw = tol?.sign ?? tol?.Sign ?? src?.toleranceSign;
    const valRaw = tol?.value ?? tol?.Value ?? tol?.val ?? src?.toleranceValue;
    const typeRaw = tol?.type ?? src?.toleranceType ?? "";
    const trimmedVal = valRaw != null ? String(valRaw).trim() : "";
    return {
      signRaw,
      value: trimmedVal,
      hasValue: trimmedVal !== "",
      type: String(typeRaw).trim().toLowerCase(),
    };
  };

  const primary = readTolerance(primarySource);
  const secondary = readTolerance(secondarySource);

  const rawSign = primary.signRaw ?? secondary.signRaw;
  const value = primary.hasValue ? primary.value : secondary.hasValue ? secondary.value : "2.0";
  const type = primary.type || secondary.type;

  return {
    sign: normalizePlusMinusSign(rawSign),
    value,
    type,
  };
};

export const generateRadiographySummaryRows = (testData: any, hasTimer: boolean = false) => {
  const rows: any[] = [];
  let srNo = 1;

  const asDisplayNumber = (value: any): string | null => {
    if (value === undefined || value === null || value === "") return null;
    const n = typeof value === "number" ? value : parseFloat(String(value));
    return Number.isNaN(n) ? String(value).trim() || null : String(Number(n));
  };
  const getNumeric = (val: any): number => {
    if (val == null || val === "") return NaN;
    if (typeof val === "number") return val;
    if (typeof val === "string") return parseFloat(val);
    if (typeof val === "object" && "value" in val) return parseFloat(val.value);
    return NaN;
  };

  const addRowsForTest = (
    parameter: string,
    testRows: Array<{
      specified: string | number;
      measured: string | number;
      tolerance: string;
      remarks: "Pass" | "Fail";
    }>,
    toleranceRowSpan: boolean = false,
    measuredRowSpan: boolean = false
  ) => {
    if (testRows.length === 0) return;

    const sharedTolerance = toleranceRowSpan ? testRows[0]?.tolerance : null;
    const sharedMeasured = measuredRowSpan ? testRows[0]?.measured : null;

    testRows.forEach((testRow, idx) => {
      rows.push({
        srNo: idx === 0 ? srNo++ : null,
        parameter: idx === 0 ? parameter : null,
        rowSpan: idx === 0 ? testRows.length : 0,
        specified: testRow.specified,
        measured: measuredRowSpan ? (idx === 0 ? sharedMeasured : null) : testRow.measured,
        measuredRowSpan: measuredRowSpan ? (idx === 0 ? testRows.length : 0) : 0,
        hasMeasuredRowSpan: measuredRowSpan,
        tolerance: toleranceRowSpan ? (idx === 0 ? sharedTolerance : null) : testRow.tolerance,
        toleranceRowSpan: toleranceRowSpan ? (idx === 0 ? testRows.length : 0) : 0,
        hasToleranceRowSpan: toleranceRowSpan,
        remarks: testRow.remarks,
        isFirstRow: idx === 0,
      });
    });
  };

  // 1. Congruence of Radiation & Optical Field
  if (testData.congruence?.congruenceMeasurements && Array.isArray(testData.congruence.congruenceMeasurements)) {
    const validRows = testData.congruence.congruenceMeasurements.filter((row: any) => row.dimension || (row.percentFED != null && row.percentFED !== ""));
    if (validRows.length > 0) {
      const testRows = validRows.map((row: any) => {
        const percentFED = displayNumeric(row.percentFED);
        const tolerance = displayNumeric(row.tolerance, "2");
        const isPass = row.remark === "Pass" || (percentFED !== "-" && parseFloat(percentFED) <= parseFloat(tolerance));
        return {
          specified: row.dimension || "-",
          measured: percentFED !== "-" ? `${percentFED}%` : "-",
          tolerance: `≤ ${tolerance}%`,
          remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
        };
      });
      addRowsForTest("Congruence of Radiation & Optical Field", testRows);
    }
  }

  // 2. Central Beam Alignment
  if (testData.centralBeamAlignment?.observedTilt) {
    const tiltValue = testData.centralBeamAlignment.observedTilt.value || "-";
    const toleranceOperator = testData.centralBeamAlignment.tolerance?.operator || "<=";
    const toleranceValue = testData.centralBeamAlignment.tolerance?.value || "5";
    let isPass = false;
    if (testData.centralBeamAlignment.observedTilt.remark === "Pass" || testData.centralBeamAlignment.observedTilt.remark === "PASS") {
      isPass = true;
    } else if (testData.centralBeamAlignment.observedTilt.remark === "Fail" || testData.centralBeamAlignment.observedTilt.remark === "FAIL") {
      isPass = false;
    } else if (tiltValue !== "-") {
      const observed = parseFloat(tiltValue);
      const tol = parseFloat(toleranceValue);
      if (!isNaN(observed) && !isNaN(tol)) {
        if (toleranceOperator === "<" || toleranceOperator === "<=") isPass = observed <= tol;
        else if (toleranceOperator === ">" || toleranceOperator === ">=") isPass = observed > tol;
        else if (toleranceOperator === "=") isPass = Math.abs(observed - tol) < 0.01;
      }
    }
    const specifiedValue = `${toleranceOperator} ${toleranceValue}°`;
    const toleranceDisplay = `${toleranceOperator} ${toleranceValue}°`;
    addRowsForTest("Central Beam Alignment", [{
      specified: specifiedValue,
      measured: formatCentralBeamObservedTilt(tiltValue),
      tolerance: toleranceDisplay,
      remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
    }]);
  }

  // 3. Effective Focal Spot Size
  if (testData.effectiveFocalSpot?.focalSpots && Array.isArray(testData.effectiveFocalSpot.focalSpots)) {
    const validRows = testData.effectiveFocalSpot.focalSpots.filter((spot: any) => spot.focusType || spot.measuredWidth);
    if (validRows.length > 0) {
      const formatValue = (val: any) => {
        if (val === undefined || val === null || val === "") return null;
        const numVal = typeof val === 'number' ? val : parseFloat(val);
        if (isNaN(numVal)) return null;
        return numVal.toFixed(1);
      };
      const toleranceCriteria = testData.effectiveFocalSpot.toleranceCriteria || {};
      const smallMultiplier = parseFloat(toleranceCriteria.small?.multiplier || "0.5");
      const smallLimit = parseFloat(toleranceCriteria.small?.upperLimit || "0.8");
      const mediumMultiplier = parseFloat(toleranceCriteria.medium?.multiplier || "0.4");
      const mediumLower = parseFloat(toleranceCriteria.medium?.lowerLimit || "0.8");
      const mediumUpper = parseFloat(toleranceCriteria.medium?.upperLimit || "1.5");
      const largeMultiplier = parseFloat(toleranceCriteria.large?.multiplier || "0.3");
      const toleranceStr = formatEffectiveFocalSpotToleranceStr(smallMultiplier, smallLimit, mediumMultiplier, mediumLower, mediumUpper, largeMultiplier);
      const testRows = validRows.map((spot: any) => {
        const isPass = spot.remark === "Pass" || spot.remark === "PASS";
        const statedWidth = formatValue(spot.statedWidth);
        return {
          specified: statedWidth !== null ? `${statedWidth} mm` : "-",
          measured: formatValue(spot.measuredWidth) !== null ? `${formatValue(spot.measuredWidth)} mm` : "-",
          tolerance: toleranceStr,
          remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
        };
      });
      addRowsForTest("Effective Focal Spot Size", testRows, true);
    }
  }

  // 4. Accuracy of Irradiation Time (timer units only; matches ViewServiceReport detailed numbering)
  if (hasTimer && testData.accuracyOfIrradiationTime?.irradiationTimes && Array.isArray(testData.accuracyOfIrradiationTime.irradiationTimes)) {
    const validRows = testData.accuracyOfIrradiationTime.irradiationTimes.filter((row: any) => row.setTime || row.measuredTime);
    if (validRows.length > 0) {
      const toleranceOperator = testData.accuracyOfIrradiationTime.tolerance?.operator || "<=";
      const toleranceValue = testData.accuracyOfIrradiationTime.tolerance?.value || "5";
      const testRows = validRows.map((row: any) => {
        const setTime = parseFloat(row.setTime);
        const measuredTime = parseFloat(row.measuredTime);
        let isPass = false;
        if (!isNaN(setTime) && !isNaN(measuredTime) && setTime > 0) {
          const errorVal = Math.abs((measuredTime - setTime) / setTime * 100);
          const tol = parseFloat(toleranceValue);
          if (toleranceOperator === "<=") isPass = errorVal <= tol;
          else if (toleranceOperator === ">=") isPass = errorVal >= tol;
          else if (toleranceOperator === "=") isPass = Math.abs(errorVal - tol) < 0.01;
        }
        return {
          specified: row.setTime || "-",
          measured: row.measuredTime || "-",
          tolerance: `${toleranceOperator} ${toleranceValue}%`,
          remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
        };
      });
      addRowsForTest("Accuracy of Irradiation Time(sec)", testRows);
    }
  }

  // 5. Accuracy of Operating Potential
  {
    const primaryRows = Array.isArray(testData.accuracyOfOperatingPotential?.table2)
      ? testData.accuracyOfOperatingPotential.table2
      : [];
    const fallbackRows = Array.isArray(testData.totalFilteration?.measurements)
      ? testData.totalFilteration.measurements.map((row: any) => {
          const measuredValues = Array.isArray(row.measuredValues) ? row.measuredValues : [];
          const nums = measuredValues.map((v: any) => parseFloat(v)).filter((n: number) => !isNaN(n));
          const computedAvg = nums.length ? (nums.reduce((a: number, b: number) => a + b, 0) / nums.length).toFixed(2) : "";
          return {
            setKV: row.appliedKvp || row.setKV || "",
            avgKvp: row.averageKvp || computedAvg || "",
            remarks: row.remarks || "",
          };
        })
      : [];
    const sourceRows = primaryRows.length > 0 ? primaryRows : fallbackRows;
    const validRows = sourceRows.filter((row: any) => row.setKV || row.appliedKvp || row.avgKvp || row.averageKvp);
    if (validRows.length > 0) {
      const { sign: toleranceSign, value: toleranceValue, type: toleranceType } =
        resolveOperatingPotentialTolerance(testData);
      const testRows = validRows.map((row: any) => {
        let isPass = false;
        if (row.remarks === "PASS" || row.remarks === "Pass") isPass = true;
        else if (row.remarks === "FAIL" || row.remarks === "Fail") isPass = false;
        else {
          const appliedKvp = parseFloat(row.setKV || row.appliedKvp);
          const avgKvp = parseFloat(row.avgKvp || row.averageKvp);
          const tol = parseFloat(toleranceValue);
          if (!isNaN(appliedKvp) && !isNaN(avgKvp) && appliedKvp > 0 && !isNaN(tol)) {
            if (toleranceType === "percent") {
              const allowedDiff = (appliedKvp * tol) / 100;
              if (toleranceSign === "+") isPass = avgKvp <= appliedKvp + allowedDiff;
              else if (toleranceSign === "-") isPass = avgKvp >= appliedKvp - allowedDiff;
              else isPass = Math.abs(avgKvp - appliedKvp) <= allowedDiff;
            } else {
              if (toleranceSign === "+") isPass = avgKvp <= appliedKvp + tol;
              else if (toleranceSign === "-") isPass = avgKvp >= appliedKvp - tol;
              else isPass = Math.abs(avgKvp - appliedKvp) <= tol;
            }
          }
        }
        return {
          specified: row.setKV || row.appliedKvp || "-",
          measured: row.avgKvp || row.averageKvp || "-",
          tolerance: formatKvpAccuracyTolerance(toleranceSign, toleranceValue),
          remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
        };
      });
      addRowsForTest("Accuracy of Operating Potential (kVp Accuracy)", testRows, true);
    }
  }

  // 6. Total Filtration (separate summary parameter row, like Mobile)
  const fixedTf = testData.totalFilteration?.totalFiltration || null;
  const mobileLikeTf = testData.accuracyOfOperatingPotential?.totalFiltration || null;
  const hasFixedTfData = !!(fixedTf && (fixedTf.atKvp || fixedTf.required || fixedTf.measured));
  const hasMobileLikeTfData = !!(mobileLikeTf && (mobileLikeTf.atKvp || mobileLikeTf.required || mobileLikeTf.measured));
  const tfSource = hasFixedTfData ? fixedTf : (hasMobileLikeTfData ? mobileLikeTf : null);
  if (tfSource) {
    const measuredStr = String(tfSource.required ?? tfSource.measured ?? "-");
    const atKvp = String(tfSource.atKvp ?? "-");
    const ft =
      (hasFixedTfData ? testData.totalFilteration?.filtrationTolerance : testData.accuracyOfOperatingPotential?.filtrationTolerance) || {
        forKvGreaterThan70: "1.5",
        forKvBetween70And100: "2.0",
        forKvGreaterThan100: "2.5",
        kvThreshold1: "70",
        kvThreshold2: "100",
      };
    const { remark, requiredMmAl } = evaluateTotalFiltrationPassFail(atKvp, measuredStr, ft);
    const isPass = remark === "PASS";
    addRowsForTest("Total Filtration", [{
      specified: atKvp !== "-" ? `${atKvp} kVp` : "-",
      measured: measuredStr !== "-" ? `${measuredStr} mm Al` : "-",
      tolerance: !isNaN(requiredMmAl) ? `≥ ${requiredMmAl} mm Al` : "-",
      remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
    }], false, false);
  }

  // 7. Linearity of mA/mAs Loading
  if (testData.linearityOfMasLoading?.table2 && Array.isArray(testData.linearityOfMasLoading.table2)) {
    const validRows = testData.linearityOfMasLoading.table2.filter((row: any) => row.mAsApplied || row.col != null || row.x != null);
    if (validRows.length > 0) {
      const table1 = Array.isArray(testData.linearityOfMasLoading?.table1)
        ? testData.linearityOfMasLoading?.table1?.[0]
        : testData.linearityOfMasLoading?.table1;
      const hasTime = table1?.time !== undefined && table1?.time !== null && String(table1?.time).trim() !== "";
      const timeVal = parseFloat(String(table1?.time ?? ""));
      const isMaLoading = hasTime && !isNaN(timeVal) && timeVal > 0;
      const linearityKv = table1?.kv || testData.linearityOfMasLoading?.kv || "";
      const tolerance = parseFloat(testData.linearityOfMasLoading.tolerance ?? "0.1") || 0.1;
      const toleranceOperator = testData.linearityOfMasLoading.toleranceOperator || "<=";
      let colValue =
        testData.linearityOfMasLoading.col ||
        testData.linearityOfMasLoading.coefficient ||
        testData.linearityOfMasLoading.colValue;
      const parsedStoredCol = parseFloat(String(colValue));
      if (!colValue || isNaN(parsedStoredCol)) {
        const xValues: number[] = [];
        validRows.forEach((row: any) => {
          const outputs = (row.measuredOutputs ?? [])
            .map(getNumeric)
            .filter((v: number) => !isNaN(v) && v > 0);
          const avg = outputs.length > 0 ? outputs.reduce((a: number, b: number) => a + b, 0) / outputs.length : null;
          const mAsLabel = String(row.mAsApplied ?? row.mAsRange ?? row.ma ?? row.mA ?? "");
          const match = mAsLabel.match(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/);
          const midMas = match ? (parseFloat(match[1]) + parseFloat(match[2])) / 2 : parseFloat(mAsLabel) || 0;
          if (avg !== null && midMas > 0) {
            const denom = isMaLoading ? midMas * timeVal : midMas;
            const xVal = denom > 0 ? avg / denom : NaN;
            if (isFinite(xVal)) xValues.push(xVal);
          }
        });
        if (xValues.length > 0) {
          const xMax = Math.max(...xValues);
          const xMin = Math.min(...xValues);
          if (xMax + xMin > 0) {
            colValue = Math.abs(xMax - xMin) / (xMax + xMin);
          }
        }
      }
      const colRaw = parseFloat(String(colValue));
      const col = (!isNaN(colRaw) && isFinite(colRaw)) ? colRaw.toFixed(3) : "-";
      let isPass = testData.linearityOfMasLoading.remarks === "Pass" || testData.linearityOfMasLoading.remarks === "PASS";
      if (!isPass && col !== "-") {
        const c = parseFloat(col);
        if (toleranceOperator === "<=") isPass = c <= tolerance;
        else if (toleranceOperator === "<") isPass = c < tolerance;
        else if (toleranceOperator === ">=") isPass = c >= tolerance;
        else if (toleranceOperator === ">") isPass = c > tolerance;
      }
      const testRows = [{
        specified: linearityKv ? `at ${linearityKv} kV` : "-",
        measured: formatCoefficientOfLinearityMeasured(col),
        tolerance: `${toleranceOperator} ${tolerance}`,
        remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
      }];
      addRowsForTest(
        isMaLoading
          ? "Linearity of mA Loading Stations (Coefficient of Linearity)"
          : "Linearity of mAs Loading Stations (Coefficient of Linearity)",
        testRows
      );
    }
  }

  // 8. Consistency of Radiation Output
  if (testData.outputConsistency?.outputRows && Array.isArray(testData.outputConsistency.outputRows)) {
    const validRows = testData.outputConsistency.outputRows.filter((row: any) =>
      row.kv || row.cv || (row.outputs && row.outputs.length > 0) || row.remark
    );
    if (validRows.length > 0) {
      const toleranceOperator = testData.outputConsistency.tolerance?.operator || "<";
      const toleranceValue = testData.outputConsistency.tolerance?.value || "0.05";
      const testRows = validRows.map((row: any) => {
        const outputs: number[] = (row.outputs ?? []).map(getNumeric).filter((n: number) => !isNaN(n) && n > 0);
        const avg = outputs.length > 0 ? outputs.reduce((a: number, b: number) => a + b, 0) / outputs.length : null;
        let cvValue = row.cv || row.cov;
        if (!cvValue && avg !== null && avg > 0) {
          const variance = outputs.reduce((s: number, v: number) => s + Math.pow(v - avg, 2), 0) / outputs.length;
          const cov = Math.sqrt(variance) / avg;
          if (isFinite(cov)) cvValue = cov;
        }
        const formattedCv =
          cvValue !== undefined && cvValue !== null && cvValue !== "" && cvValue !== "-"
            ? (typeof cvValue === "number" ? cvValue.toFixed(3) : parseFloat(String(cvValue)).toFixed(3))
            : "-";
        let isPass = row.remark === "Pass" || row.remark === "PASS";
        if (!isPass && formattedCv !== "-") {
          const cv = parseFloat(formattedCv);
          const tol = parseFloat(String(toleranceValue));
          if (toleranceOperator === "<=") isPass = cv <= tol;
          else if (toleranceOperator === "<") isPass = cv < tol;
          else if (toleranceOperator === ">=") isPass = cv >= tol;
          else if (toleranceOperator === ">") isPass = cv > tol;
        }
        const masValue = row.mas || row.mAs || row.ma;
        return {
          specified: (row.kv || row.kvp) && masValue
            ? formatConsistencyOutputSpecified(row.kv || row.kvp, masValue)
            : ((row.kv || row.kvp) ? `${row.kv || row.kvp} kV` : "Varies"),
          measured: isNaN(parseFloat(formattedCv)) ? "-" : "CoV = " + formattedCv,
          tolerance: `${toleranceOperator} ${toleranceValue}`,
          remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
        };
      });
      addRowsForTest("Consistency of Radiation Output (CoV)", testRows, true);
    }
  }

  // 9. Tube Housing Leakage — measured = mGy in one hour (same as detailed view)
  if (testData.radiationLeakageLevel?.leakageMeasurements && Array.isArray(testData.radiationLeakageLevel.leakageMeasurements)) {
    const rll = testData.radiationLeakageLevel;
    const validRows = rll.leakageMeasurements.filter(
      (row: any) => row.location || row.front || row.back || row.left || row.right || row.top || row.result || row.mgy
    );
    if (validRows.length > 0) {
      const toleranceValue = rll.toleranceValue || "1";
      const maValue = parseFloat(String(rll.ma ?? rll.settings?.ma ?? "")) || 0;
      const workloadValue = parseFloat(String(rll.workload?.value ?? rll.workload ?? "")) || 0;

      const testRows = validRows.map((row: any) => {
        let measuredMGy = NaN;
        const savedMgy = parseFloat(String(row.mgy ?? ""));
        if (!isNaN(savedMgy) && String(row.mgy ?? "").trim() !== "" && String(row.mgy) !== "-") {
          measuredMGy = savedMgy;
        } else {
          const directionalValues = [row.front, row.back, row.left, row.right, row.top]
            .map((v) => parseFloat(v) || 0)
            .filter((n) => n > 0);
          const rowMax =
            directionalValues.length > 0
              ? Math.max(...directionalValues)
              : parseFloat(String(row.max ?? "")) || 0;
          if (rowMax > 0 && maValue > 0 && workloadValue > 0) {
            measuredMGy = (workloadValue * rowMax) / (60 * maValue) / 114;
          } else if (row.result !== undefined && row.result !== null && row.result !== "" && row.result !== "-") {
            const resultMr = parseFloat(String(row.result));
            if (!isNaN(resultMr)) measuredMGy = resultMr / 114;
          }
        }

        const measuredValue = !isNaN(measuredMGy) ? measuredMGy.toFixed(4) : "-";
        let isPass = row.remark === "Pass" || row.remark === "PASS";
        if (!isPass && measuredValue !== "-") {
          isPass = parseFloat(measuredValue) <= parseFloat(String(toleranceValue));
        }
        return {
          specified: row.location || "-",
          measured: measuredValue !== "-" ? `${measuredValue} mGy in one hour` : "-",
          tolerance: `< ${toleranceValue} mGy (${(parseFloat(String(toleranceValue)) || 1) * 114} mR) in one hour`,
          remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
        };
      });
      addRowsForTest(getRadiationLeakageLevelParameterTitle(validRows), testRows);
    }
  }

  // 10. Radiation Protection Survey
  if (testData.radiationProtectionSurvey?.locations && Array.isArray(testData.radiationProtectionSurvey.locations)) {
    const validRows = testData.radiationProtectionSurvey.locations.filter((loc: any) => loc.location);
    if (validRows.length > 0) {
      const testRows = validRows.map((loc: any) => {
        const isPass = loc.result === "PASS" || loc.result === "Pass";
        return {
          specified: loc.location || "-",
          measured: loc.mRPerWeek ? `${loc.mRPerWeek} mR/week` : "-",
          tolerance: loc.category === "worker" ? "≤ 40 mR/week" : "≤ 2 mR/week",
          remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
        };
      });
      addRowsForTest("Radiation Protection Survey", testRows);
    }
  }

  return rows;
};

const MainTestTableForRadiographyFixed: React.FC<MainTestTableProps> = ({ 
  testData, 
  hasTimer = false, 
  rows: providedRows,
  isContinuation = false
}) => {
  const rows = providedRows || generateRadiographySummaryRows(testData, hasTimer);

  if (rows.length === 0) {
    return <div className="text-center text-gray-500 py-10">No test results available.</div>;
  }

  return (
    <div className="mt-4 print:mt-2">
      {!isContinuation && (
        <h2 className="text-2xl font-bold text-center underline mb-4 print:mb-2 print:text-xl">
          SUMMARY OF QA TEST RESULTS
        </h2>
      )}

      <div className="overflow-x-auto print:overflow-visible print:max-w-none flex justify-center">
        <table
          className="border border-black text-xs print:text-[9px] print:min-w-full"
          style={{ width: '100%', textAlign: 'center', borderCollapse: 'collapse', borderWidth: 1, borderStyle: 'solid', borderColor: '#000' }}
        >
          <thead className="bg-gray-200">
            <tr>
              <th className="border border-black px-3 py-3 print:px-2 print:py-1.5 w-12 text-center align-middle font-bold">Sr. No.</th>
              <th className="border border-black px-4 py-3 print:px-2 print:py-1.5 text-center align-middle font-bold w-72">Parameters Used</th>
              <th className="border border-black px-4 py-3 print:px-2 print:py-1.5 text-center align-middle font-bold w-32">Specified Values</th>
              <th className="border border-black px-4 py-3 print:px-2 print:py-1.5 text-center align-middle font-bold w-32">Measured Values</th>
              <th className="border border-black px-4 py-3 print:px-2 print:py-1.5 text-center align-middle font-bold w-40">Tolerance</th>
              <th className="border border-black px-4 py-3 print:px-2 print:py-1.5 text-center align-middle font-bold bg-green-100 w-24">Remarks</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const shouldRenderTolerance =
                (!row.hasToleranceRowSpan && row.toleranceRowSpan === 0) ||
                (row.hasToleranceRowSpan && row.isFirstRow);

              const shouldRenderMeasured =
                (!row.hasMeasuredRowSpan && row.measuredRowSpan === 0) ||
                (row.hasMeasuredRowSpan && row.isFirstRow);

              return (
                <tr key={index}>
                  {row.isFirstRow && (
                    <td rowSpan={row.rowSpan} className="border border-black px-3 py-3 print:px-2 print:py-1.5 text-center align-middle">
                      {row.srNo}
                    </td>
                  )}
                  {row.isFirstRow && (
                    <td rowSpan={row.rowSpan} className="border border-black px-4 py-3 print:px-2 print:py-1.5 text-center align-middle leading-tight font-normal">
                      {row.parameter}
                    </td>
                  )}
                  <td className="border border-black px-4 py-3 text-center align-middle">{row.specified}</td>
                  {shouldRenderMeasured && (
                    <td
                      {...(row.measuredRowSpan > 0 ? { rowSpan: row.measuredRowSpan } : {})}
                      className="border border-black px-4 py-3 text-center align-middle"
                    >
                      {row.measured}
                    </td>
                  )}
                  {shouldRenderTolerance && (
                    <td
                      {...(row.toleranceRowSpan > 0 ? { rowSpan: row.toleranceRowSpan } : {})}
                      className="border border-black px-4 py-3 text-center align-middle text-xs leading-tight"
                    >
                      {row.tolerance}
                    </td>
                  )}
                  <td className={`border border-black px-4 py-3 print:px-2 print:py-1.5 text-center align-middle ${
                    row.remarks === "Pass" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                  }`}>
                    {row.remarks}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default MainTestTableForRadiographyFixed;