/* ==========================================================================
   ALPHABET OPERATIONS LOGISTICS SYSTEM - APPLICATION CONTROLLER
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
    // ----------------------------------------------------------------------
    // 1. DATA STATE & CONFIGURATION
    // ----------------------------------------------------------------------
    let googleStockData = [];
    let simIndex = 400; // Start midway through the 3-year data (approx Day 400)
    let simIsPlaying = true;
    let simSpeed = 1; // 1x, 2x, 4x
    let simTimer = null;
    
    let shipments = [];
    let warehouses = [];
    let fleetVehicles = [];
    let activeShipmentId = null;
    
    // Geographical coordinates of Google Hubs on our 800x400 Canvas
    const HUBS = {
        "Mountain View": { name: "Mountain View HQ", x: 120, y: 150, region: "USA (West)" },
        "New York": { name: "New York Hub", x: 260, y: 140, region: "USA (East)" },
        "Dublin": { name: "Dublin Gateway", x: 440, y: 100, region: "Europe" },
        "Singapore": { name: "Singapore APAC Hub", x: 670, y: 230, region: "APAC" },
        "Tokyo": { name: "Tokyo North Asia Hub", x: 720, y: 130, region: "East Asia" }
    };

    const CARRIERS = {
        "Waymo Ground": { name: "Waymo Ground", type: "Ground", speed: 75, cost: 1.2, co2: 0.1, color: "#3b82f6" },
        "Google Air": { name: "Google Air", type: "Air", speed: 820, cost: 8.5, co2: 4.8, color: "#ef4444" },
        "Ocean Freight": { name: "Ocean Freight", type: "Ocean", speed: 35, cost: 0.4, co2: 0.05, color: "#10b981" },
        "Autonomous Drone": { name: "Autonomous Drone", type: "Drone", speed: 90, cost: 2.1, co2: 0.02, color: "#8b5cf6" }
    };

    // Chart instances
    let marketChart = null;
    let statusChart = null;
    let warehouseChart = null;
    let transitChart = null;
    let detailStockChart = null;
    let detailVolumeChart = null;

    // ----------------------------------------------------------------------
    // 2. HELPER FUNCTIONS
    // ----------------------------------------------------------------------
    const randomRange = (min, max) => Math.random() * (max - min) + min;
    const randomChoice = (arr) => arr[Math.floor(Math.random() * arr.length)];
    
    function generateTrackingId() {
        return `T-GOOG-${Math.floor(100000 + Math.random() * 900000)}`;
    }

    function calculateDistance(x1, y1, x2, y2) {
        // Map distance: scale the pixel distance to kilometers (approx scale factor 25)
        return Math.floor(Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2) * 25);
    }

    // Generate random items in shipping cargo
    function generateCargoContents() {
        const items = [
            "Tensor v5 TPU Server Racks", "Pixel 10 Dev Phones", "Google Nest Thermostats",
            "Custom Fiber Optic Switches", "Liquid Cooling Radiators", "Autonomous Waymo Sensor Pods",
            "Chromebook Reference Boards", "Project Starline Prototype Displays"
        ];
        const counts = [10, 25, 100, 4, 18, 5, 200, 2];
        const index = Math.floor(Math.random() * items.length);
        return `${counts[index]}x ${items[index]}`;
    }

    // ----------------------------------------------------------------------
    // 3. CORE COMPONENT INITIALIZATION
    // ----------------------------------------------------------------------
    function initWarehouses() {
        warehouses = Object.keys(HUBS).map(key => {
            const capacity = Math.floor(randomRange(50000, 150000));
            const occupied = Math.floor(capacity * randomRange(0.4, 0.85));
            return {
                id: key,
                name: HUBS[key].name,
                region: HUBS[key].region,
                capacity: capacity,
                occupied: occupied,
                temperature: randomRange(18.5, 22.1).toFixed(1),
                alarmsCount: 0
            };
        });
    }

    function initFleet() {
        fleetVehicles = [
            { callsign: "G-AIR-101", type: "Air", status: "Active", speed: 820, load: "92%", battery: "74%", route: "SV-NY-DUB" },
            { callsign: "WAYMO-TRK-44", type: "Ground", status: "Active", speed: 72, load: "84%", battery: "100%", route: "MV-HQ to Phoenix" },
            { callsign: "G-DRONE-88", type: "Drone", status: "Active", speed: 90, load: "12%", battery: "42%", route: "NY Regional Local" },
            { callsign: "OCEAN-SEA-09", type: "Ocean", status: "Active", speed: 38, load: "95%", battery: "98%", route: "Tokyo to SF Port" },
            { callsign: "WAYMO-TRK-12", type: "Ground", status: "Idle", speed: 0, load: "0%", battery: "88%", route: "Standby Dublin" },
            { callsign: "G-AIR-204", type: "Air", status: "Maintenance", speed: 0, load: "0%", battery: "10%", route: "Hub Dublin" }
        ];
    }

    // Generate initial shipments list spread across states
    function generateInitialShipments() {
        const hubKeys = Object.keys(HUBS);
        
        for (let i = 0; i < 15; i++) {
            const originKey = randomChoice(hubKeys);
            let destKey = randomChoice(hubKeys);
            while (destKey === originKey) destKey = randomChoice(hubKeys);
            
            const carrierKey = randomChoice(Object.keys(CARRIERS));
            const status = i < 5 ? "Delivered" : i < 12 ? "In Transit" : i < 14 ? "Pending" : "Exception";
            
            const newShip = createShipmentObject(originKey, destKey, carrierKey, status);
            
            // Adjust progress based on status
            if (status === "Delivered") {
                newShip.progress = 100;
            } else if (status === "In Transit") {
                newShip.progress = Math.floor(randomRange(10, 90));
            } else if (status === "Exception") {
                newShip.progress = Math.floor(randomRange(30, 70));
                newShip.history.unshift({
                    date: getSimulatedDateString(),
                    event: `Incident flagged: ${getExceptionReason(newShip.carrier)}`
                });
            }
            
            shipments.push(newShip);
        }
    }

    // Helper to construct shipment object
    function createShipmentObject(originKey, destKey, carrierKey, initialStatus = "Pending") {
        const trackingId = generateTrackingId();
        const origin = HUBS[originKey];
        const dest = HUBS[destKey];
        const carrier = CARRIERS[carrierKey];
        const distance = calculateDistance(origin.x, origin.y, dest.x, dest.y);
        const weight = Math.floor(randomRange(100, 8000));
        
        // Base value on Google stock closing price for variations, scaled by weight
        const currentStockPrice = googleStockData[simIndex] ? googleStockData[simIndex].close : 150;
        const cargoValue = Math.floor(weight * currentStockPrice * randomRange(0.8, 1.5));
        
        const etaDays = Math.max(1, Math.ceil(distance / (carrier.speed * 8))); // 8 hours driving/flight per day representation
        const etaDate = new Date(new Date(getSimulatedDateString()).getTime() + etaDays * 24 * 60 * 60 * 1000);

        return {
            id: trackingId,
            originKey: originKey,
            destKey: destKey,
            origin: origin.name,
            destination: dest.name,
            carrier: carrier.name,
            carrierType: carrier.type,
            contents: generateCargoContents(),
            weight: weight,
            value: cargoValue,
            status: initialStatus,
            progress: initialStatus === "Pending" ? 0 : 5,
            distance: distance,
            speed: carrier.speed,
            eta: etaDate.toLocaleDateString('en-US', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
            history: [
                { date: getSimulatedDateString(), event: "Shipment generated & logistics path calculated." },
                { date: getSimulatedDateString(), event: "Assigned to carrier " + carrier.name }
            ]
        };
    }

    function getExceptionReason(carrierName) {
        const reasons = {
            "Waymo Ground": ["Severe traffic hold on Interstate route", "Sensors recalibration required in transit", "Adverse weather hold"],
            "Google Air": ["Turbulence diversion or runway queue delays", "Global air traffic clearance hold", "Cargo manifesting audit"],
            "Ocean Freight": ["Customs container scan delay at gateway port", "Adverse sea weather slowing transit speeds", "Port congestion at berth"],
            "Autonomous Drone": ["Sudden headwind gusts exceeding safety tolerances", "Battery sensor safety self-check trigger", "GPS waypoint updates pending GPS lock"]
        };
        return randomChoice(reasons[carrierName] || ["Operations team manual inspection hold"]);
    }

    function getSimulatedDateString() {
        if (!googleStockData || googleStockData.length === 0 || !googleStockData[simIndex]) {
            return new Date().toLocaleDateString('en-US');
        }
        return googleStockData[simIndex].date;
    }

    // ----------------------------------------------------------------------
    // 4. CHARTS SETUP & CONFIGURATION (Highcharts)
    // ----------------------------------------------------------------------
    
    // Theme options for beautiful dark theme aesthetics
    const darkThemeOptions = {
        chart: {
            backgroundColor: 'transparent',
            style: { fontFamily: 'Inter, sans-serif' }
        },
        title: { style: { color: '#f8fafc', font: '600 15px Outfit, sans-serif' } },
        xAxis: {
            gridLineColor: 'rgba(255, 255, 255, 0.05)',
            lineColor: 'rgba(255, 255, 255, 0.12)',
            tickColor: 'rgba(255, 255, 255, 0.12)',
            labels: { style: { color: '#94a3b8', fontSize: '10px' } }
        },
        yAxis: {
            gridLineColor: 'rgba(255, 255, 255, 0.05)',
            lineColor: 'rgba(255, 255, 255, 0.12)',
            tickColor: 'rgba(255, 255, 255, 0.12)',
            labels: { style: { color: '#94a3b8', fontSize: '10px' } }
        },
        plotOptions: {
            series: {
                marker: { symbol: 'circle' }
            }
        }
    };

    function initHighcharts() {
        // A. Overview Page: stock price vs logistics volume trend
        const sliceData = googleStockData.slice(Math.max(0, simIndex - 30), simIndex + 1);
        const categories = sliceData.map(d => d.date);
        const stockPrices = sliceData.map(d => d.close);
        // Map volume to a correlated dispatch counts
        const shipVolumes = sliceData.map(d => Math.floor(d.volume / 600000)); 

        marketChart = Highcharts.chart('stock-logistics-chart', {
            chart: { type: 'areaspline', backgroundColor: 'transparent' },
            title: { text: null },
            xAxis: {
                categories: categories,
                crosshair: true,
                labels: {
                    formatter: function () {
                        // Formats date label: "YYYY-MM-DD" -> "MMM DD"
                        const parts = this.value.split('-');
                        if(parts.length < 3) return this.value;
                        const date = new Date(parts[0], parts[1]-1, parts[2]);
                        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                    }
                }
            },
            yAxis: [{
                title: { text: 'Shipments Dispatched', style: { color: '#3b82f6' } },
                labels: { style: { color: '#3b82f6' } }
            }, {
                title: { text: 'GOOGL Stock Close Price ($)', style: { color: '#f59e0b' } },
                labels: { style: { color: '#f59e0b' } },
                opposite: true
            }],
            tooltip: {
                shared: true,
                backgroundColor: 'rgba(10, 14, 26, 0.95)',
                borderColor: '#3b82f6',
                style: { color: '#f8fafc' }
            },
            series: [{
                name: 'Daily Shipments',
                yAxis: 0,
                data: shipVolumes,
                color: '#3b82f6',
                fillColor: {
                    linearGradient: { x1: 0, y1: 0, x2: 0, y2: 1 },
                    stops: [
                        [0, 'rgba(59, 130, 246, 0.2)'],
                        [1, 'rgba(59, 130, 246, 0)']
                    ]
                }
            }, {
                name: 'GOOGL Close Price ($)',
                yAxis: 1,
                data: stockPrices,
                color: '#f59e0b',
                dashStyle: 'ShortDash'
            }],
            credits: { enabled: false }
        });

        // B. Overview Page: status distribution donut
        const statusCounts = getStatusCounts();
        statusChart = Highcharts.chart('status-donut-chart', {
            chart: { type: 'pie', backgroundColor: 'transparent' },
            title: { text: null },
            tooltip: {
                pointFormat: '{series.name}: <b>{point.y} ({point.percentage:.1f}%)</b>',
                backgroundColor: 'rgba(10, 14, 26, 0.95)',
                borderColor: '#10b981',
                style: { color: '#f8fafc' }
            },
            plotOptions: {
                pie: {
                    innerSize: '65%',
                    borderWidth: 0,
                    dataLabels: { enabled: false },
                    showInLegend: true
                }
            },
            legend: {
                itemStyle: { color: '#94a3b8', fontSize: '11px' },
                itemHoverStyle: { color: '#f8fafc' }
            },
            series: [{
                name: 'Shipments',
                data: [
                    { name: 'Delivered', y: statusCounts.delivered, color: '#10b981' },
                    { name: 'In Transit', y: statusCounts.inTransit, color: '#3b82f6' },
                    { name: 'Pending', y: statusCounts.pending, color: '#8b5cf6' },
                    { name: 'Exception', y: statusCounts.exception, color: '#ef4444' }
                ]
            }],
            credits: { enabled: false }
        });

        // C. Warehouses horizontal stacked bar
        const whNames = warehouses.map(w => w.id);
        const whOccupied = warehouses.map(w => w.occupied);
        const whAvailable = warehouses.map(w => w.capacity - w.occupied);

        warehouseChart = Highcharts.chart('warehouse-bar-chart', {
            chart: { type: 'bar', backgroundColor: 'transparent' },
            title: { text: null },
            xAxis: { categories: whNames },
            yAxis: { min: 0, title: { text: 'Sqm Capacity' } },
            legend: {
                itemStyle: { color: '#94a3b8', fontSize: '10px' },
                itemHoverStyle: { color: '#f8fafc' }
            },
            plotOptions: {
                series: { stacking: 'normal', borderWidth: 0 }
            },
            series: [{
                name: 'Space Occupied',
                data: whOccupied,
                color: 'rgba(59, 130, 246, 0.7)'
            }, {
                name: 'Space Available',
                data: whAvailable,
                color: 'rgba(255, 255, 255, 0.05)'
            }],
            credits: { enabled: false }
        });

        // D. Transit Efficiency Chart
        transitChart = Highcharts.chart('transit-efficiency-chart', {
            chart: { type: 'column', backgroundColor: 'transparent' },
            title: { text: null },
            xAxis: { categories: ['Waymo Ground', 'Google Air', 'Ocean Freight', 'Autonomous Drone'] },
            yAxis: [{
                title: { text: 'Speed (km/h)' }
            }, {
                title: { text: 'CO₂ Intensity (kg/km)' },
                opposite: true
            }],
            legend: {
                itemStyle: { color: '#94a3b8', fontSize: '10px' },
                itemHoverStyle: { color: '#f8fafc' }
            },
            series: [{
                name: 'Cruising Speed',
                data: [75, 820, 35, 90],
                color: '#3b82f6',
                yAxis: 0
            }, {
                name: 'CO₂ Impact Rate',
                data: [0.1, 4.8, 0.05, 0.02],
                color: '#ef4444',
                yAxis: 1
            }],
            credits: { enabled: false }
        });

        // E. Detailed Analytics Page Charts
        initDetailedAnalyticsCharts();
    }

    function initDetailedAnalyticsCharts() {
        const fullStockPrices = googleStockData.map(d => [new Date(d.date).getTime(), d.close]);
        const fullVolumes = googleStockData.map(d => [new Date(d.date).getTime(), d.volume]);

        detailStockChart = Highcharts.chart('detailed-stock-chart', {
            chart: { type: 'line', backgroundColor: 'transparent' },
            title: { text: null },
            xAxis: { type: 'datetime' },
            yAxis: { title: { text: 'GOOGL Price ($)' } },
            series: [{
                name: 'Closing Price',
                data: fullStockPrices,
                color: '#f59e0b',
                lineWidth: 1.5,
                tooltip: { valueDecimals: 2 }
            }],
            credits: { enabled: false }
        });

        detailVolumeChart = Highcharts.chart('detailed-volume-chart', {
            chart: { type: 'column', backgroundColor: 'transparent' },
            title: { text: null },
            xAxis: { type: 'datetime' },
            yAxis: { title: { text: 'Volume Traded (Daily)' } },
            series: [{
                name: 'Trading Volume',
                data: fullVolumes,
                color: '#3b82f6'
            }],
            credits: { enabled: false }
        });
    }

    function updateCharts() {
        if (!marketChart || !statusChart || !warehouseChart) return;

        // 1. Update Market Spline
        const sliceData = googleStockData.slice(Math.max(0, simIndex - 30), simIndex + 1);
        const categories = sliceData.map(d => d.date);
        const stockPrices = sliceData.map(d => d.close);
        const shipVolumes = sliceData.map(d => Math.floor(d.volume / 600000));

        marketChart.xAxis[0].setCategories(categories, false);
        marketChart.series[0].setData(shipVolumes, false);
        marketChart.series[1].setData(stockPrices, false);
        marketChart.redraw();

        // 2. Update Status Donut
        const counts = getStatusCounts();
        statusChart.series[0].setData([
            { name: 'Delivered', y: counts.delivered, color: '#10b981' },
            { name: 'In Transit', y: counts.inTransit, color: '#3b82f6' },
            { name: 'Pending', y: counts.pending, color: '#8b5cf6' },
            { name: 'Exception', y: counts.exception, color: '#ef4444' }
        ]);

        // 3. Update Warehouse occupy levels dynamically
        // Add subtle fluctuations
        warehouses.forEach(w => {
            const delta = Math.floor(randomRange(-1500, 2000));
            w.occupied = Math.max(w.capacity * 0.2, Math.min(w.capacity * 0.98, w.occupied + delta));
        });
        warehouseChart.series[0].setData(warehouses.map(w => w.occupied), false);
        warehouseChart.series[1].setData(warehouses.map(w => w.capacity - w.occupied), false);
        warehouseChart.redraw();
    }

    function getStatusCounts() {
        return {
            delivered: shipments.filter(s => s.status === 'Delivered').length,
            inTransit: shipments.filter(s => s.status === 'In Transit').length,
            pending: shipments.filter(s => s.status === 'Pending').length,
            exception: shipments.filter(s => s.status === 'Exception').length
        };
    }

    // ----------------------------------------------------------------------
    // 5. RENDERING ENGINE (DOM MANIPULATIONS)
    // ----------------------------------------------------------------------
    function renderOverviewStats() {
        const counts = getStatusCounts();
        
        // Active In-Transit count
        document.getElementById('kpi-active').innerText = counts.inTransit;
        
        // Total Cargo Value calculation
        const totalValue = shipments
            .filter(s => s.status === 'In Transit' || s.status === 'Pending')
            .reduce((sum, s) => sum + s.value, 0);
        document.getElementById('kpi-value').innerText = `$${(totalValue / 1000).toFixed(1)}K`;

        // Current dispatches based on Google stock volume
        const currentDataPoint = googleStockData[simIndex];
        if (currentDataPoint) {
            const rawVol = currentDataPoint.volume;
            document.getElementById('kpi-stock-volume').innerText = Math.floor(rawVol / 100000).toLocaleString();
            
            // Adjust trends dynamically to feel alive
            const priceChange = ((currentDataPoint.close - currentDataPoint.open) / currentDataPoint.open * 100).toFixed(1);
            const trendVal = document.getElementById('trend-value');
            if (priceChange >= 0) {
                trendVal.className = "trend positive";
                trendVal.innerHTML = `<i data-lucide="arrow-up-right"></i> +${priceChange}%`;
            } else {
                trendVal.className = "trend negative";
                trendVal.innerHTML = `<i data-lucide="arrow-down-left"></i> ${priceChange}%`;
            }
        }
        
        // Success rate calculation
        const finished = shipments.filter(s => s.status === 'Delivered' || s.status === 'Exception');
        if (finished.length > 0) {
            const rate = ((shipments.filter(s => s.status === 'Delivered').length / shipments.length) * 100).toFixed(1);
            document.getElementById('kpi-success').innerText = `${rate}%`;
        }

        // Exceptions badge count
        const exceptionCount = counts.exception;
        const exBadge = document.getElementById('exception-badge-count');
        exBadge.innerText = exceptionCount;
        exBadge.className = exceptionCount > 0 ? "badge badge-error" : "badge hidden";

        // Render Exceptions Feed
        const exceptionsFeed = document.getElementById('exceptions-list-container');
        exceptionsFeed.innerHTML = "";
        
        const activeExceptions = shipments.filter(s => s.status === 'Exception');
        if (activeExceptions.length === 0) {
            exceptionsFeed.innerHTML = `
                <div class="exceptions-empty">
                    <i data-lucide="shield-check"></i>
                    <span>All operations within limits. Zero critical system exceptions.</span>
                </div>
            `;
        } else {
            activeExceptions.forEach(s => {
                const latestHist = s.history[0] ? s.history[0].event : "Route check required";
                const timeStr = s.history[0] ? s.history[0].date : getSimulatedDateString();
                exceptionsFeed.innerHTML += `
                    <div class="exception-item" onclick="showShipmentInTracker('${s.id}')">
                        <div class="exception-icon"><i data-lucide="alert-octagon"></i></div>
                        <div class="exception-info">
                            <div class="exception-meta">
                                <span class="exception-id">${s.id}</span>
                                <span class="exception-time">${timeStr}</span>
                            </div>
                            <span class="exception-msg">${latestHist}</span>
                        </div>
                    </div>
                `;
            });
        }

        lucide.createIcons(); // render SVG icons inside items
    }

    function renderOverviewTable() {
        const tbody = document.getElementById('overview-shipments-tbody');
        tbody.innerHTML = "";
        
        // Show the top 5 most recent/important shipments
        const displayList = shipments.slice(0, 8);
        
        displayList.forEach(s => {
            let statusColor = "blue";
            if (s.status === "Delivered") statusColor = "green";
            if (s.status === "Pending") statusColor = "yellow";
            if (s.status === "Exception") statusColor = "red";

            tbody.innerHTML += `
                <tr>
                    <td class="font-bold">${s.id}</td>
                    <td>${s.originKey}</td>
                    <td>${s.destKey}</td>
                    <td><span class="text-secondary">${s.contents}</span></td>
                    <td>
                        <span class="badge badge-${statusColor}">
                            <i data-lucide="${getCarrierIcon(s.carrierType)}"></i> ${s.carrier}
                        </span>
                    </td>
                    <td><span class="badge badge-${statusColor}">${s.status}</span></td>
                    <td class="progress-bar-cell">
                        <div class="progress-track">
                            <div class="progress-fill ${statusColor}" style="width: ${s.progress}%"></div>
                        </div>
                        <span class="progress-text">${s.progress}%</span>
                    </td>
                    <td>
                        <button class="btn btn-secondary btn-xs" onclick="showShipmentInTracker('${s.id}')">
                            <i data-lucide="eye"></i> View
                        </button>
                    </td>
                </tr>
            `;
        });
        lucide.createIcons();
    }

    function getCarrierIcon(type) {
        switch (type) {
            case "Air": return "plane";
            case "Ground": return "truck";
            case "Ocean": return "ship";
            case "Drone": return "satellite-dish";
            default: return "package";
        }
    }

    function renderShipmentTrackerList() {
        const listContainer = document.getElementById('tracker-shipment-list');
        listContainer.innerHTML = "";

        // Filters
        const searchQuery = document.getElementById('shipment-filter-search').value.toLowerCase();
        const statusFilter = document.getElementById('shipment-filter-status').value;
        const carrierFilter = document.getElementById('shipment-filter-carrier').value;

        const filtered = shipments.filter(s => {
            const matchesSearch = s.id.toLowerCase().includes(searchQuery) ||
                s.origin.toLowerCase().includes(searchQuery) ||
                s.destination.toLowerCase().includes(searchQuery) ||
                s.contents.toLowerCase().includes(searchQuery);
            const matchesStatus = statusFilter === 'all' || s.status === statusFilter;
            const matchesCarrier = carrierFilter === 'all' || s.carrier === carrierFilter;
            
            return matchesSearch && matchesStatus && matchesCarrier;
        });

        if (filtered.length === 0) {
            listContainer.innerHTML = `
                <div class="exceptions-empty">
                    <i data-lucide="package"></i>
                    <span>No shipments match the current filters.</span>
                </div>
            `;
            lucide.createIcons();
            return;
        }

        filtered.forEach(s => {
            let statusColor = "blue";
            if (s.status === "Delivered") statusColor = "green";
            if (s.status === "Pending") statusColor = "yellow";
            if (s.status === "Exception") statusColor = "red";

            const isSelected = s.id === activeShipmentId ? 'selected' : '';

            listContainer.innerHTML += `
                <div class="shipment-item-card ${isSelected}" onclick="selectShipment('${s.id}')">
                    <div class="item-card-header">
                        <span class="item-card-id">${s.id}</span>
                        <span class="badge badge-${statusColor}">${s.status}</span>
                    </div>
                    <div class="item-card-route">
                        <span>${s.originKey}</span>
                        <i data-lucide="arrow-right"></i>
                        <span>${s.destKey}</span>
                    </div>
                    <div class="item-card-footer">
                        <span>${s.carrier}</span>
                        <span>${s.progress}%</span>
                    </div>
                </div>
            `;
        });
        lucide.createIcons();
    }

    function renderShipmentDetail() {
        const detailBlock = document.getElementById('shipment-detail-content');
        const emptyBlock = document.getElementById('empty-detail-state');

        if (!activeShipmentId) {
            detailBlock.classList.add('hidden');
            emptyBlock.classList.remove('hidden');
            return;
        }

        const shipment = shipments.find(s => s.id === activeShipmentId);
        if (!shipment) return;

        detailBlock.classList.remove('hidden');
        emptyBlock.classList.add('hidden');

        // Fields
        document.getElementById('detail-tracking-id').innerText = shipment.id;
        document.getElementById('detail-carrier-name').innerText = shipment.carrier;
        document.getElementById('detail-weight').innerText = shipment.weight.toLocaleString() + " kg";
        document.getElementById('detail-origin-full').innerText = shipment.origin;
        document.getElementById('detail-destination-full').innerText = shipment.destination;
        document.getElementById('detail-contents-list').innerText = shipment.contents;
        document.getElementById('detail-cargo-val').innerText = `$${shipment.value.toLocaleString()}`;

        // Status badge
        let badgeClass = "badge-blue";
        if (shipment.status === "Delivered") badgeClass = "badge-green";
        if (shipment.status === "Pending") badgeClass = "badge-yellow";
        if (shipment.status === "Exception") badgeClass = "badge-red";
        
        const badge = document.getElementById('detail-status-badge');
        badge.innerText = shipment.status;
        badge.className = `status-badge badge ${badgeClass}`;

        // Telemetry indicators
        const velocityText = document.getElementById('detail-velocity');
        const distanceText = document.getElementById('detail-distance-rem');
        const etaText = document.getElementById('detail-eta-text');

        if (shipment.status === 'Delivered') {
            velocityText.innerText = "0 km/h";
            distanceText.innerText = "0 km";
            etaText.innerText = "Completed";
        } else if (shipment.status === 'Pending') {
            velocityText.innerText = "0 km/h";
            distanceText.innerText = `${shipment.distance} km`;
            etaText.innerText = "Awaiting loading";
        } else if (shipment.status === 'Exception') {
            velocityText.innerText = "0 km/h (Paused)";
            distanceText.innerText = `${Math.floor(shipment.distance * (1 - shipment.progress / 100))} km`;
            etaText.innerText = "Unknown - Delayed";
        } else {
            velocityText.innerText = `${shipment.speed} km/h`;
            distanceText.innerText = `${Math.floor(shipment.distance * (1 - shipment.progress / 100))} km`;
            etaText.innerText = shipment.eta;
        }

        // Stepper Timelines
        updateTimelineStepper(shipment);
        
        // Redraw canvas map
        drawRouteMap(shipment);
    }

    function updateTimelineStepper(shipment) {
        const stepOrdered = document.getElementById('step-ordered');
        const stepProcessed = document.getElementById('step-processed');
        const stepTransit = document.getElementById('step-intransit');
        const stepDelivery = document.getElementById('step-outfordelivery');
        const stepDelivered = document.getElementById('step-delivered');

        // Reset
        [stepOrdered, stepProcessed, stepTransit, stepDelivery, stepDelivered].forEach(step => {
            step.className = "timeline-step";
        });

        // Set date readouts
        document.getElementById('step-ordered-date').innerText = shipment.history[1] ? shipment.history[1].date : shipment.history[0].date;
        document.getElementById('step-processed-date').innerText = shipment.history[0] ? shipment.history[0].date : "--";
        
        if (shipment.status === "Pending") {
            stepOrdered.className = "timeline-step active";
            document.getElementById('step-intransit-date').innerText = "--";
            document.getElementById('step-outfordelivery-date').innerText = "--";
            document.getElementById('step-delivered-date').innerText = "--";
        } else if (shipment.progress < 20) {
            stepOrdered.className = "timeline-step completed";
            stepProcessed.className = "timeline-step active";
            document.getElementById('step-intransit-date').innerText = "--";
            document.getElementById('step-outfordelivery-date').innerText = "--";
            document.getElementById('step-delivered-date').innerText = "--";
        } else if (shipment.status === "Exception") {
            stepOrdered.className = "timeline-step completed";
            stepProcessed.className = "timeline-step completed";
            stepTransit.className = "timeline-step exception";
            document.getElementById('step-intransit-date').innerText = getSimulatedDateString();
            document.getElementById('step-outfordelivery-date').innerText = "--";
            document.getElementById('step-delivered-date').innerText = "--";
        } else if (shipment.progress >= 20 && shipment.progress < 90) {
            stepOrdered.className = "timeline-step completed";
            stepProcessed.className = "timeline-step completed";
            stepTransit.className = "timeline-step active";
            document.getElementById('step-intransit-date').innerText = getSimulatedDateString();
            document.getElementById('step-outfordelivery-date').innerText = "--";
            document.getElementById('step-delivered-date').innerText = "--";
        } else if (shipment.progress >= 90 && shipment.progress < 100) {
            stepOrdered.className = "timeline-step completed";
            stepProcessed.className = "timeline-step completed";
            stepTransit.className = "timeline-step completed";
            stepDelivery.className = "timeline-step active";
            document.getElementById('step-intransit-date').innerText = getSimulatedDateString();
            document.getElementById('step-outfordelivery-date').innerText = getSimulatedDateString();
            document.getElementById('step-delivered-date').innerText = "--";
        } else if (shipment.status === "Delivered") {
            stepOrdered.className = "timeline-step completed";
            stepProcessed.className = "timeline-step completed";
            stepTransit.className = "timeline-step completed";
            stepDelivery.className = "timeline-step completed";
            stepDelivered.className = "timeline-step completed";
            document.getElementById('step-intransit-date').innerText = getSimulatedDateString();
            document.getElementById('step-outfordelivery-date').innerText = getSimulatedDateString();
            document.getElementById('step-delivered-date').innerText = getSimulatedDateString();
        }
        lucide.createIcons();
    }

    function renderWarehouseSection() {
        const container = document.getElementById('warehouse-cards-container');
        container.innerHTML = "";

        warehouses.forEach(w => {
            const occRatio = w.occupied / w.capacity;
            const pct = Math.floor(occRatio * 100);
            
            let fillClass = "safe";
            if (occRatio > 0.7 && occRatio <= 0.9) fillClass = "warning";
            if (occRatio > 0.9) fillClass = "danger";

            container.innerHTML += `
                <div class="warehouse-card glass-panel">
                    <div class="wh-header">
                        <div class="wh-title-block">
                            <span class="wh-name">${w.id}</span>
                            <span class="wh-region">${w.region}</span>
                        </div>
                        <span class="wh-icon"><i data-lucide="warehouse"></i></span>
                    </div>
                    <div class="wh-capacity-block">
                        <div class="wh-cap-label">
                            <span>Occupancy</span>
                            <span>${pct}%</span>
                        </div>
                        <div class="wh-cap-bar">
                            <div class="wh-cap-fill ${fillClass}" style="width: ${pct}%"></div>
                        </div>
                    </div>
                    <div class="wh-stats-grid">
                        <div class="wh-stat-box">
                            <span class="wh-stat-lbl">Temp</span>
                            <span class="wh-stat-val">${w.temperature}°C</span>
                        </div>
                        <div class="wh-stat-box">
                            <span class="wh-stat-lbl">Capacity</span>
                            <span class="wh-stat-val">${Math.floor(w.capacity / 1000)}k m³</span>
                        </div>
                    </div>
                </div>
            `;
        });

        // Populate Restock Alerts table
        const alertsBody = document.getElementById('inventory-alerts-tbody');
        alertsBody.innerHTML = "";

        const mockStockItems = [
            { item: "TPU v5 Board", category: "Hardware", location: "Mountain View", qty: 45, limit: 100 },
            { item: "Liquid Nitrogen Tube", category: "Cooling", location: "Singapore", qty: 12, limit: 50 },
            { item: "Waymo Camera Kit", category: "Sensors", location: "Mountain View", qty: 22, limit: 30 },
            { item: "Pixel 10 Enclosure", category: "Devices", location: "Tokyo", qty: 140, limit: 120 },
            { item: "Optic Fiber Transceiver", category: "Networking", location: "Dublin", qty: 23, limit: 80 }
        ];

        mockStockItems.forEach(item => {
            const isLow = item.qty < item.limit;
            const pct = Math.min(100, Math.floor((item.qty / item.limit) * 100));
            const fillStyle = isLow ? "background-color: var(--google-red)" : "background-color: var(--google-green)";
            const badgeClass = isLow ? "badge-red" : "badge-green";
            const badgeText = isLow ? "RESTOCK REQUIRED" : "SAFE";

            alertsBody.innerHTML += `
                <tr>
                    <td class="font-bold">${item.item}</td>
                    <td>${item.category}</td>
                    <td>${item.location}</td>
                    <td><strong>${item.qty} units</strong></td>
                    <td>${item.limit} units</td>
                    <td>
                        <div class="mini-gauge-track">
                            <div class="mini-gauge-fill" style="width: ${pct}%; ${fillStyle}"></div>
                        </div>
                    </td>
                    <td><span class="badge ${badgeClass}">${badgeText}</span></td>
                </tr>
            `;
        });
        lucide.createIcons();
    }

    function renderFleetSection() {
        const tbody = document.getElementById('fleet-tbody');
        tbody.innerHTML = "";
        
        fleetVehicles.forEach(v => {
            let statusColor = "blue";
            if (v.status === "Active") statusColor = "green";
            if (v.status === "Maintenance") statusColor = "red";
            if (v.status === "Idle") statusColor = "yellow";

            const speedAltitude = v.type === "Air" ? `${v.speed} km/h (11,000 m)` : v.speed > 0 ? `${v.speed} km/h` : "--";

            tbody.innerHTML += `
                <tr>
                    <td class="font-bold">${v.callsign}</td>
                    <td><span class="badge badge-blue"><i data-lucide="${getCarrierIcon(v.type)}"></i> ${v.type}</span></td>
                    <td><span class="badge badge-${statusColor}">${v.status}</span></td>
                    <td>${speedAltitude}</td>
                    <td>${v.load}</td>
                    <td>${v.battery}</td>
                    <td><span class="text-secondary">${v.route}</span></td>
                </tr>
            `;
        });
        lucide.createIcons();
    }

    function renderAnalyticsLogs() {
        const tbody = document.getElementById('analytics-stock-tbody');
        tbody.innerHTML = "";

        // Show the trailing log entries around current simIndex
        const start = Math.max(0, simIndex - 20);
        const end = Math.min(googleStockData.length - 1, simIndex + 10);
        
        for (let i = end; i >= start; i--) {
            const d = googleStockData[i];
            if (!d) continue;
            
            const isCurrent = i === simIndex ? "style='background-color: rgba(59,130,246,0.08); font-weight: 600'" : "";
            const indicator = i === simIndex ? " <span class='badge badge-blue'>CURRENT DAY</span>" : "";
            
            tbody.innerHTML += `
                <tr ${isCurrent}>
                    <td>${d.date}${indicator}</td>
                    <td>$${d.open.toFixed(2)}</td>
                    <td>$${d.high.toFixed(2)}</td>
                    <td>$${d.low.toFixed(2)}</td>
                    <td>$${d.close.toFixed(2)}</td>
                    <td>${d.volume.toLocaleString()}</td>
                    <td>${Math.floor(d.volume / 600000)} dispatches</td>
                </tr>
            `;
        }
    }

    // ----------------------------------------------------------------------
    // 6. DYNAMIC CANVAS MAP ROUTE PLOTTER
    // ----------------------------------------------------------------------
    let mapAnimFrame = null;
    let mapAnimPct = 0;

    function drawRouteMap(shipment) {
        if (mapAnimFrame) {
            cancelAnimationFrame(mapAnimFrame);
        }

        const canvas = document.getElementById('route-map-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        
        // Resize canvas to match display size
        const rect = canvas.getBoundingClientRect();
        canvas.width = rect.width;
        canvas.height = rect.height;

        const originNode = HUBS[shipment.originKey];
        const destNode = HUBS[shipment.destKey];

        if (!originNode || !destNode) return;

        // Scaling ratios to handle responsive canvas resizing
        const scaleX = canvas.width / 800;
        const scaleY = canvas.height / 400;

        const origX = originNode.x * scaleX;
        const origY = originNode.y * scaleY;
        const destX = destNode.x * scaleX;
        const destY = destNode.y * scaleY;

        let curPct = shipment.progress;

        function animate() {
            // Clear canvas
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            
            // Draw premium map grid / dots background
            drawMapBackground(ctx, canvas.width, canvas.height, scaleX, scaleY);
            
            // Draw connections between all major hubs as faint background lines
            drawNetworkHubs(ctx, scaleX, scaleY);

            // Draw current active route path (curved line)
            // Midpoint helper for curve bend (arc bezier representation)
            const midX = (origX + destX) / 2;
            const midY = Math.min(origY, destY) - 50 * scaleY; // bend arc upwards

            // Draw route trail
            ctx.beginPath();
            ctx.moveTo(origX, origY);
            ctx.quadraticCurveTo(midX, midY, destX, destY);
            ctx.strokeStyle = "rgba(59, 130, 246, 0.15)";
            ctx.lineWidth = 3;
            ctx.setLineDash([5, 5]);
            ctx.stroke();
            ctx.setLineDash([]); // Reset dash

            // Draw completed route trail glow
            const pathPoints = getBezierPoints(origX, origY, midX, midY, destX, destY, 100);
            const activeIndex = Math.floor(curPct);
            
            if (activeIndex > 0) {
                ctx.beginPath();
                ctx.moveTo(origX, origY);
                for (let i = 1; i <= activeIndex; i++) {
                    ctx.lineTo(pathPoints[i].x, pathPoints[i].y);
                }
                ctx.strokeStyle = shipment.status === 'Exception' ? "rgba(239, 68, 68, 0.4)" : "rgba(56, 189, 248, 0.4)";
                ctx.lineWidth = 3;
                ctx.stroke();
            }

            // Draw Hub Points
            Object.keys(HUBS).forEach(key => {
                const node = HUBS[key];
                const nx = node.x * scaleX;
                const ny = node.y * scaleY;
                const isEndpoints = key === shipment.originKey || key === shipment.destKey;

                // Outer animated pulse for endpoints
                if (isEndpoints) {
                    const pulseRadius = 8 + 6 * Math.sin(Date.now() / 200);
                    ctx.beginPath();
                    ctx.arc(nx, ny, pulseRadius, 0, Math.PI * 2);
                    ctx.fillStyle = key === shipment.originKey ? "rgba(59, 130, 246, 0.15)" : "rgba(16, 185, 129, 0.15)";
                    ctx.fill();
                }

                // Inner core node
                ctx.beginPath();
                ctx.arc(nx, ny, 6, 0, Math.PI * 2);
                ctx.fillStyle = isEndpoints ? (key === shipment.originKey ? "#3b82f6" : "#10b981") : "#1e293b";
                ctx.strokeStyle = isEndpoints ? "#ffffff" : "rgba(255, 255, 255, 0.2)";
                ctx.lineWidth = 2;
                ctx.fill();
                ctx.stroke();

                // Labels
                ctx.fillStyle = "#94a3b8";
                ctx.font = "bold 10px Inter";
                ctx.fillText(key, nx - 20, ny - 12);
            });

            // Draw current location vehicle marker
            if (activeIndex < 100 && activeIndex >= 0) {
                const currentPos = pathPoints[activeIndex];
                
                // Pulsing dot marker
                const pointGlow = 4 + 3 * Math.sin(Date.now() / 150);
                ctx.beginPath();
                ctx.arc(currentPos.x, currentPos.y, pointGlow, 0, Math.PI * 2);
                ctx.fillStyle = shipment.status === 'Exception' ? "#ef4444" : "#38bdf8";
                ctx.shadowColor = shipment.status === 'Exception' ? "#ef4444" : "#38bdf8";
                ctx.shadowBlur = 10;
                ctx.fill();
                
                // Reset shadow
                ctx.shadowBlur = 0;

                ctx.beginPath();
                ctx.arc(currentPos.x, currentPos.y, 4, 0, Math.PI * 2);
                ctx.fillStyle = "#ffffff";
                ctx.fill();
                
                // Display vehicle speed tag
                ctx.fillStyle = "#ffffff";
                ctx.font = "9px Inter";
                const speedLabel = shipment.status === 'Exception' ? "INCIDENT EXCEPTION" : `${shipment.speed} km/h`;
                ctx.fillText(speedLabel, currentPos.x + 8, currentPos.y + 3);
            }

            mapAnimFrame = requestAnimationFrame(animate);
        }

        animate();
    }

    function drawMapBackground(ctx, width, height, scaleX, scaleY) {
        ctx.fillStyle = "rgba(4, 8, 18, 1)";
        ctx.fillRect(0, 0, width, height);

        // Grid lines
        ctx.strokeStyle = "rgba(255, 255, 255, 0.02)";
        ctx.lineWidth = 1;
        const gridSize = 40;
        
        for (let x = 0; x < width; x += gridSize) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            ctx.stroke();
        }
        for (let y = 0; y < height; y += gridSize) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
        }
    }

    function drawNetworkHubs(ctx, scaleX, scaleY) {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.03)";
        ctx.lineWidth = 1;
        
        const keys = Object.keys(HUBS);
        for (let i = 0; i < keys.length; i++) {
            for (let j = i + 1; j < keys.length; j++) {
                const nodeA = HUBS[keys[i]];
                const nodeB = HUBS[keys[j]];
                ctx.beginPath();
                ctx.moveTo(nodeA.x * scaleX, nodeA.y * scaleY);
                ctx.lineTo(nodeB.x * scaleX, nodeB.y * scaleY);
                ctx.stroke();
            }
        }
    }

    // Bezier curve coordinate calculations
    function getBezierPoints(p0x, p0y, p1x, p1y, p2x, p2y, steps) {
        const points = [];
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const x = (1 - t) * (1 - t) * p0x + 2 * (1 - t) * t * p1x + t * t * p2x;
            const y = (1 - t) * (1 - t) * p0y + 2 * (1 - t) * t * p1y + t * t * p2y;
            points.push({ x: x, y: y });
        }
        return points;
    }

    // ----------------------------------------------------------------------
    // 7. SIMULATION ENGINE LOOP & SCHEDULER
    // ----------------------------------------------------------------------
    function toggleSimulation() {
        simIsPlaying = !simIsPlaying;
        const playBtn = document.getElementById('sim-play-pause');
        
        if (simIsPlaying) {
            playBtn.innerHTML = `<i data-lucide="pause"></i>`;
            startSimLoop();
            document.querySelector('.theme-info .status-indicator').className = "status-indicator online";
            document.querySelector('.theme-info .status-text').innerText = "Sim Active";
        } else {
            playBtn.innerHTML = `<i data-lucide="play"></i>`;
            clearInterval(simTimer);
            document.querySelector('.theme-info .status-indicator').className = "status-indicator";
            document.querySelector('.theme-info .status-text').innerText = "Sim Paused";
        }
        lucide.createIcons();
    }

    function adjustSimSpeed() {
        if (simSpeed === 1) simSpeed = 2;
        else if (simSpeed === 2) simSpeed = 4;
        else simSpeed = 1;

        document.getElementById('sim-speed').querySelector('.speed-text').innerText = `${simSpeed}x`;
        if (simIsPlaying) {
            clearInterval(simTimer);
            startSimLoop();
        }
    }

    function startSimLoop() {
        const baseInterval = 2500; // 2.5 seconds per trading day tick at 1x
        simTimer = setInterval(() => {
            tickSimulation();
        }, baseInterval / simSpeed);
    }

    function tickSimulation() {
        if (simIndex >= googleStockData.length - 1) {
            simIndex = 0; // wrap simulation back to start
        } else {
            simIndex++;
        }

        const currentDay = googleStockData[simIndex];
        if (!currentDay) return;

        // A. Update Sim Date display
        const simDateEl = document.getElementById('sim-date');
        simDateEl.innerText = getSimulatedDateString();
        
        // B. Spawn new shipments driven by Google stock trade volume spikes
        // Typically volume ranges from 15m to 40m.
        const dayVolume = currentDay.volume;
        const dispatchThreshold = 30000000;
        if (dayVolume > dispatchThreshold && Math.random() > 0.4) {
            spawnShipmentFromVolume();
        }

        // C. Update progress on active shipments
        updateActiveShipmentsProgress();

        // D. Refresh views & charts
        renderOverviewStats();
        renderOverviewTable();
        renderShipmentTrackerList();
        renderShipmentDetail();
        renderWarehouseSection();
        renderFleetSection();
        renderAnalyticsLogs();
        updateCharts();
    }

    function spawnShipmentFromVolume() {
        const hubKeys = Object.keys(HUBS);
        const originKey = randomChoice(hubKeys);
        let destKey = randomChoice(hubKeys);
        while (destKey === originKey) destKey = randomChoice(hubKeys);
        
        const carrierKey = randomChoice(Object.keys(CARRIERS));
        const newShip = createShipmentObject(originKey, destKey, carrierKey, "In Transit");
        
        shipments.unshift(newShip);
        if (shipments.length > 50) {
            shipments.pop(); // keep array capped
        }

        // Faint status update log
        newShip.history.unshift({
            date: getSimulatedDateString(),
            event: "Shipment customs manifest cleared. Handed to cargo pilot."
        });
    }

    function updateActiveShipmentsProgress() {
        shipments.forEach(s => {
            if (s.status === "In Transit") {
                // Progress increments depending on carrier speeds
                // Drones and ground trucks move slower, air freight fast
                let step = 10;
                if (s.carrierType === "Ground") step = 12;
                if (s.carrierType === "Air") step = 35;
                if (s.carrierType === "Ocean") step = 6;
                if (s.carrierType === "Drone") step = 18;

                s.progress = Math.min(100, s.progress + Math.floor(randomRange(step * 0.7, step * 1.3)));

                if (s.progress >= 100) {
                    s.status = "Delivered";
                    s.history.unshift({
                        date: getSimulatedDateString(),
                        event: "Delivered & verified by gate security. Proof of delivery uploaded."
                    });
                } else {
                    // Small chance of cargo exceptions (e.g. 2% chance per tick)
                    if (Math.random() < 0.02) {
                        s.status = "Exception";
                        s.history.unshift({
                            date: getSimulatedDateString(),
                            event: `Logistics Exception: ${getExceptionReason(s.carrier)}`
                        });
                    }
                }
            } else if (s.status === "Pending") {
                // 50% chance to move pending items into active transit
                if (Math.random() > 0.5) {
                    s.status = "In Transit";
                    s.progress = 5;
                    s.history.unshift({
                        date: getSimulatedDateString(),
                        event: "Departed hub gateway, scanning telemetry transponder."
                    });
                }
            }
        });
    }

    // ----------------------------------------------------------------------
    // 8. TABS & FORM CONTROLLERS (Event Handlers)
    // ----------------------------------------------------------------------
    function setupEventHandlers() {
        // Tab switching logic
        const menuItems = document.querySelectorAll('.menu-item');
        menuItems.forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                const sectionName = item.getAttribute('data-section');
                
                // Deactivate all sections & menu items
                document.querySelectorAll('.dashboard-section').forEach(sec => sec.classList.remove('active'));
                menuItems.forEach(mi => mi.classList.remove('active'));
                
                // Activate target
                document.getElementById(`section-${sectionName}`).classList.add('active');
                item.classList.add('active');

                // Update Header Titles
                const pageTitles = {
                    overview: { title: "Operations Overview", subtitle: "Real-time logistics analytics driven by Alphabet market performance" },
                    shipments: { title: "Global Shipment Tracker", subtitle: "Live satellite routing, progress timelines, and custom dispatches" },
                    warehouses: { title: "Warehouse Optimization", subtitle: "Volumetric space capacities, automated stock restocks and metrics" },
                    fleet: { title: "Autonomous Fleet Center", subtitle: "Active Waymo vehicles, cargo methods, efficiency ratios, and telemetry" },
                    analytics: { title: "Market Integration Analytics", subtitle: "Detailed correlation charts of Alphabet stock price (GOOGL) over 3 years" }
                };
                document.getElementById('page-title').innerText = pageTitles[sectionName].title;
                document.getElementById('page-subtitle').innerText = pageTitles[sectionName].subtitle;

                // Redraw maps/charts if navigating
                if (sectionName === 'shipments') {
                    setTimeout(() => renderShipmentDetail(), 50);
                } else if (sectionName === 'analytics') {
                    setTimeout(() => {
                        detailStockChart.reflow();
                        detailVolumeChart.reflow();
                    }, 50);
                } else if (sectionName === 'overview') {
                    setTimeout(() => {
                        marketChart.reflow();
                        statusChart.reflow();
                        warehouseChart.reflow();
                        transitChart.reflow();
                    }, 50);
                }
            });
        });

        // Global search input filters recent table and shipments
        document.getElementById('global-search').addEventListener('input', (e) => {
            const query = e.target.value.toLowerCase();
            if (query !== "") {
                // Auto switch to shipments tab to search details
                document.querySelector('[data-section="shipments"]').click();
                document.getElementById('shipment-filter-search').value = query;
                renderShipmentTrackerList();
            }
        });

        // Tracker section filter listeners
        document.getElementById('shipment-filter-search').addEventListener('input', renderShipmentTrackerList);
        document.getElementById('shipment-filter-status').addEventListener('change', renderShipmentTrackerList);
        document.getElementById('shipment-filter-carrier').addEventListener('change', renderShipmentTrackerList);

        // Sidebar new shipment trigger
        document.getElementById('open-new-shipment-btn').addEventListener('click', toggleNewShipmentModal);
        document.getElementById('close-new-shipment-btn').addEventListener('click', toggleNewShipmentModal);
        document.getElementById('form-cancel-btn').addEventListener('click', toggleNewShipmentModal);
        
        // Simulation buttons
        document.getElementById('sim-play-pause').addEventListener('click', toggleSimulation);
        document.getElementById('sim-speed').addEventListener('click', adjustSimSpeed);
        document.getElementById('view-all-shipments-btn').addEventListener('click', () => {
            document.querySelector('[data-section="shipments"]').click();
        });

        // Incident button detail handler
        document.getElementById('detail-incident-btn').addEventListener('click', () => {
            if (!activeShipmentId) return;
            const ship = shipments.find(s => s.id === activeShipmentId);
            if (ship && ship.status !== 'Delivered') {
                ship.status = "Exception";
                ship.history.unshift({
                    date: getSimulatedDateString(),
                    event: "Manual system flag: Operations team filed cargo status inspection."
                });
                renderShipmentDetail();
                renderOverviewStats();
                renderShipmentTrackerList();
            }
        });

        // Reroute button detail handler
        document.getElementById('detail-reroute-btn').addEventListener('click', () => {
            if (!activeShipmentId) return;
            const ship = shipments.find(s => s.id === activeShipmentId);
            if (ship && ship.status === 'Exception') {
                ship.status = "In Transit";
                ship.history.unshift({
                    date: getSimulatedDateString(),
                    event: "Rerouting resolved. Cleared obstacles, resumed shipment."
                });
                renderShipmentDetail();
                renderOverviewStats();
                renderShipmentTrackerList();
            }
        });

        // Form Submit
        document.getElementById('new-shipment-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const originKey = document.getElementById('form-origin').value;
            const destKey = document.getElementById('form-destination').value;
            const carrierKey = document.getElementById('form-carrier').value;
            const cargo = document.getElementById('form-cargo').value;
            const weight = parseInt(document.getElementById('form-weight').value);
            
            if (originKey === destKey) {
                alert("Origin and destination hubs cannot be the same location.");
                return;
            }

            const newShip = createShipmentObject(originKey, destKey, carrierKey, "Pending");
            newShip.contents = cargo;
            newShip.weight = weight;

            // Custom value calculation
            const customVal = document.getElementById('form-value').value;
            if (customVal !== "") {
                newShip.value = parseInt(customVal);
            }

            shipments.unshift(newShip);
            
            toggleNewShipmentModal();
            // Clear form
            document.getElementById('new-shipment-form').reset();
            
            // Switch to shipments tracker and select it
            document.querySelector('[data-section="shipments"]').click();
            selectShipment(newShip.id);

            // Re-render
            renderOverviewStats();
            renderOverviewTable();
            renderShipmentTrackerList();
        });

        // Auto-restock low inventory items
        document.getElementById('trigger-restock-all-btn').addEventListener('click', () => {
            alert("Inventory request sent. Auto-dispatch drone restocks scheduled for Google Hubs.");
        });

        // Fleet filter button toggle
        document.querySelectorAll('[data-fleet-filter]').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('[data-fleet-filter]').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                
                const filterType = btn.getAttribute('data-fleet-filter');
                filterFleetTable(filterType);
            });
        });
    }

    function filterFleetTable(type) {
        const tbody = document.getElementById('fleet-tbody');
        tbody.innerHTML = "";
        
        const filtered = type === 'all' ? fleetVehicles : fleetVehicles.filter(v => v.type === type);
        
        filtered.forEach(v => {
            let statusColor = "blue";
            if (v.status === "Active") statusColor = "green";
            if (v.status === "Maintenance") statusColor = "red";
            if (v.status === "Idle") statusColor = "yellow";

            const speedAltitude = v.type === "Air" ? `${v.speed} km/h (11,000 m)` : v.speed > 0 ? `${v.speed} km/h` : "--";

            tbody.innerHTML += `
                <tr>
                    <td class="font-bold">${v.callsign}</td>
                    <td><span class="badge badge-blue"><i data-lucide="${getCarrierIcon(v.type)}"></i> ${v.type}</span></td>
                    <td><span class="badge badge-${statusColor}">${v.status}</span></td>
                    <td>${speedAltitude}</td>
                    <td>${v.load}</td>
                    <td>${v.battery}</td>
                    <td><span class="text-secondary">${v.route}</span></td>
                </tr>
            `;
        });
        lucide.createIcons();
    }

    function toggleNewShipmentModal() {
        const modal = document.getElementById('new-shipment-modal');
        modal.classList.toggle('hidden');
    }

    // Global scope wrappers for elements rendered inside dynamically generated HTML strings
    window.selectShipment = function(id) {
        activeShipmentId = id;
        renderShipmentTrackerList();
        renderShipmentDetail();
    };

    window.showShipmentInTracker = function(id) {
        // Switch section to shipments
        document.querySelector('[data-section="shipments"]').click();
        selectShipment(id);
    };

    // ----------------------------------------------------------------------
    // 9. APP ENTRY POINT LOADING
    // ----------------------------------------------------------------------
    function startApplication() {
        document.getElementById('sim-date').innerText = getSimulatedDateString();
        
        // Initializations
        initWarehouses();
        initFleet();
        generateInitialShipments();
        
        // Setup Charts
        initHighcharts();
        
        // Initial Render
        renderOverviewStats();
        renderOverviewTable();
        renderShipmentTrackerList();
        renderWarehouseSection();
        renderFleetSection();
        renderAnalyticsLogs();
        
        // Setup listeners
        setupEventHandlers();
        
        // Start simulation ticking
        startSimLoop();
    }

    // Load static google historical stock price data first
    fetch('google_data.json')
        .then(response => response.json())
        .then(data => {
            googleStockData = data;
            startApplication();
        })
        .catch(err => {
            console.error("Failed to load Google stock dataset:", err);
            // Backup generate mock stock data if file loading error happens
            googleStockData = [];
            let mockPrice = 130;
            let mockVol = 25000000;
            const today = new Date();
            for (let i = 1000; i >= 0; i--) {
                const date = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
                mockPrice += randomRange(-1.5, 1.8);
                mockVol = Math.floor(mockVol * randomRange(0.8, 1.2));
                googleStockData.push({
                    date: date.toISOString().split('T')[0],
                    open: mockPrice - 1,
                    high: mockPrice + 1.5,
                    low: mockPrice - 2,
                    close: mockPrice,
                    volume: mockVol
                });
            }
            startApplication();
        });
});
