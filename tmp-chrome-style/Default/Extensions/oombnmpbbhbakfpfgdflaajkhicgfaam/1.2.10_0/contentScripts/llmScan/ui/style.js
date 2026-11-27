const detectionMarkStylesCSS = /*CSS*/ `
.detection-mark__logo {
    height: 28px;
    width: 28px;
    display: block;
    position: relative;
    cursor: pointer;
}

.detection-mark__logo[data-bps-llm-scan-icon-side="right"][data-bps-llm-scan-icon-position="outside"] {
    border-top-right-radius: 6px;
    border-bottom-right-radius: 6px;
}

.detection-mark__logo[data-bps-llm-scan-icon-side="right"][data-bps-llm-scan-icon-position="inside"] {
    border-bottom-left-radius: 6px;
    border-top-right-radius: 6px;
    border-bottom-right-radius: 0;
    transform: translateX(-26px);
}

.detection-mark__logo[data-bps-llm-scan-icon-side="right"][data-bps-llm-scan-icon-position="inside"][data-bps-llm-scan-icon-height-match] {
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 6px;
}

.detection-mark__logo[data-bps-llm-scan-icon-side="left"][data-bps-llm-scan-icon-position="outside"] {
    border-top-left-radius: 6px;
    border-bottom-left-radius: 6px;
}

.detection-mark__logo[data-bps-llm-scan-icon-side="left"][data-bps-llm-scan-icon-position="inside"] {
    border-top-left-radius: 6px;
    border-bottom-right-radius: 6px;
    border-bottom-left-radius: 0;
    transform: translateX(26px);
}

.detection-mark__logo[data-bps-llm-scan-icon-side="left"][data-bps-llm-scan-icon-position="inside"][data-bps-llm-scan-icon-height-match] {
    border-bottom-right-radius: 0;
    border-bottom-left-radius: 6px;
}
`;
