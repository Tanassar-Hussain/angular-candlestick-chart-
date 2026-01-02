import {
  Component,
  AfterViewInit,
  ElementRef,
  ViewChild,
  OnDestroy,
} from '@angular/core';
import {
  init,
  dispose,
  getSupportedOverlays,
  getSupportedIndicators,
} from 'klinecharts';

// Type definitions for chart data structures
interface CandleData {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface ExtendedCandleData extends CandleData {
  dataIndex: number;
  priceRange: string;
  bodySize: string;
  isGreen: boolean;
}

interface CrosshairData {
  dataIndex: number;
  kLineData: CandleData;
  timestamp: number;
  isValid: boolean;
}

interface MousePosition {
  x: number;
  y: number;
}

interface ConvertResult {
  dataIndex?: number;
  value?: number;
}

interface ChartInstance {
  createIndicator(name: string, isStack?: boolean, options?: any): void;
  setSymbol(symbol: { ticker: string }): void;
  setPeriod(period: { span: number; type: string }): void;
  subscribeAction(action: string, callback: (data: any) => void): void;
  getDataList(): CandleData[];
  updateData(data: CandleData): void;
  convertFromPixel(point: { x: number; y: number }, options: { paneId: string }): ConvertResult;
  getVisibleRange(): { from: number; to: number } | null;
}

interface DebugChart {
  chart: () => ChartInstance | null;
  showTestModal: () => void;
  chartElement: () => HTMLElement | null;
  clickedData: () => ExtendedCandleData | null;
  showModal: () => boolean;
}

declare global {
  interface Window {
    debugChart?: DebugChart;
  }
}

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
})
export class AppComponent implements AfterViewInit, OnDestroy {
  @ViewChild('chartContainer', { static: true }) chartContainer!: ElementRef;

  private chart: ChartInstance | null = null;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  supports = getSupportedIndicators();
  currentPrice: number = 0;
  isRealTimeActive: boolean = false;
  updateInterval: number = 500;
  clickedCandleData: ExtendedCandleData | null = null;
  showCandleDetails: boolean = false;

  lastCrosshairData: CrosshairData | null = null;

  lastMousePosition: MousePosition | null = null;

  showTradingInterface: boolean = false;
  tradingAction: 'buy' | 'sell' = 'buy';
  tradingMessage: string = '';
  selectedStock: CandleData | null = null;

  ngOnInit(): void {
    console.log(this.supports);
  }

  ngAfterViewInit(): void {
    console.log('=== ngAfterViewInit called ===');
    console.log('Chart container element:', this.chartContainer);

    this.initChart();
    this.setupRealTimeUpdates();

    window.debugChart = {
      chart: () => this.chart,
      showTestModal: () => this.showTestCandle(),
      chartElement: () => document.getElementById('k-line-chart'),
      clickedData: () => this.clickedCandleData,
      showModal: () => this.showCandleDetails,
    };

    console.log('Debug object added to window.debugChart');
  }

  ngOnDestroy(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
    if (this.chart) {
      dispose('k-line-chart');
    }
  }

  formatPrice(price: number): string {
    return price.toFixed(2);
  }

  formatTimestamp(timestamp: number): string {
    return new Date(timestamp).toLocaleString();
  }

  toggleRealTimeUpdates(): void {
    if (this.isRealTimeActive) {
      this.stopRealTimeUpdates();
    } else {
      this.startRealTimeUpdates();
    }
  }

  onUpdateIntervalChange(event: Event): void {
    const target = event.target as HTMLInputElement;
    const newInterval = parseInt(target.value);
    this.updateInterval = newInterval;

    if (this.isRealTimeActive) {
      this.stopRealTimeUpdates();
      this.startRealTimeUpdates();
    }
  }

  closeCandleDetails(): void {
    this.showCandleDetails = false;
    this.clickedCandleData = null;
  }

  onBuyStock(): void {
    console.log('=== BUY STOCK CLICKED ===');

    if (this.clickedCandleData) {
      this.selectedStock = { ...this.clickedCandleData };
      this.tradingAction = 'buy';
      this.tradingMessage = `Buying stock at price: ${this.formatPrice(
        this.clickedCandleData.close
      )}`;

      // Close candle details modal
      this.closeCandleDetails();

      // Show trading interface
      this.showTradingInterface = true;

      console.log('Trading data:', {
        action: 'buy',
        price: this.clickedCandleData.close,
        timestamp: this.clickedCandleData.timestamp,
      });
    }
  }

  onSellStock(): void {
    console.log('=== SELL STOCK CLICKED ===');

    if (this.clickedCandleData) {
      this.selectedStock = { ...this.clickedCandleData };
      this.tradingAction = 'sell';
      this.tradingMessage = `Selling stock at price: ${this.formatPrice(
        this.clickedCandleData.close
      )}`;

      // Close candle details modal
      this.closeCandleDetails();

      // Show trading interface
      this.showTradingInterface = true;

      console.log('Trading data:', {
        action: 'sell',
        price: this.clickedCandleData.close,
        timestamp: this.clickedCandleData.timestamp,
      });
    }
  }

  closeTradingInterface(): void {
    this.showTradingInterface = false;
    this.selectedStock = null;
    this.tradingMessage = '';
  }

  private initChart(): void {
    this.chart = init('k-line-chart') as ChartInstance;
    this.chart.createIndicator('MA', false, { id: 'candle_pane' });
    this.chart.createIndicator('VOL');
    this.chart.setSymbol({ ticker: 'TestSymbol' });
    this.chart.setPeriod({ span: 1, type: 'day' });

    console.log('Chart initialized:', this.chart);

    setTimeout(() => {
      this.setupChartClickHandler();
    }, 1000);
  }

  private setupChartClickHandler(): void {
    const chartElement = document.getElementById('k-line-chart');
    console.log('Chart element found:', chartElement);

    if (!chartElement) {
      console.error('Chart element not found - trying with ViewChild');
      const element = this.chartContainer?.nativeElement;
      console.log('ViewChild element:', element);
      if (element) {
        this.addClickHandler(element);
      }
      return;
    }

    this.addClickHandler(chartElement);
  }

  private addClickHandler(element: HTMLElement): void {
    console.log('Adding right-click handler to element:', element);

    element.addEventListener('mousemove', (event: MouseEvent) => {
      this.lastMousePosition = { x: event.offsetX, y: event.offsetY };
    });

    element.addEventListener('contextmenu', (event: MouseEvent) => {
      console.log('=== CHART RIGHT-CLICKED (DOM) ===');
      console.log('Event:', event);
      console.log('OffsetX:', event.offsetX, 'OffsetY:', event.offsetY);
      console.log('Chart object:', this.chart);

      event.preventDefault();
      event.stopPropagation();
      this.getCanleDataFromClick(event);
    });

    element.addEventListener('click', (event: MouseEvent) => {
      console.log('=== CHART LEFT-CLICKED (DOM) ===');
      console.log(
        'Left-click detected - use right-click to view candle details'
      );
    });

    // element.addEventListener('mousedown', (event: MouseEvent) => {
    //   console.log('=== CHART MOUSEDOWN ===');
    //   console.log('Event:', event);
    // });

    if (!this.chart) {
      console.error('Chart not initialized');
      return;
    }

    try {
      this.chart.subscribeAction('onCrosshairChange', (data: Partial<CrosshairData>) => {
        if (data && data.dataIndex !== undefined && data.kLineData) {
          this.lastCrosshairData = {
            dataIndex: data.dataIndex,
            kLineData: data.kLineData,
            timestamp: Date.now(),
            isValid: true,
          };

          if (data.dataIndex % 10 === 0) {
            console.log(' Crosshair over candle:', data.dataIndex);
          }
        } else {
          this.lastCrosshairData = null;
        }
      });
      console.log('Crosshair change event subscribed successfully');
    } catch (error) {
      console.error('Error subscribing to crosshair change:', error);
    }
  }

  private showTestCandle(): void {
    console.log('Showing test candle');

    if (!this.chart) {
      console.log('Chart not initialized');
      return;
    }

    const chartData = this.chart.getDataList();
    console.log('Chart data available:', chartData ? chartData.length : 'none');

    if (chartData && chartData.length > 0) {
      const lastIndex = chartData.length - 1;
      const lastCandle = chartData[lastIndex];
      console.log('Using last candle:', lastCandle);
      this.onCandleClick(lastCandle, lastIndex);
    } else {
      const dummyCandle: CandleData = {
        timestamp: Date.now(),
        open: 100,
        high: 110,
        low: 95,
        close: 105,
        volume: 1000,
      };
      console.log('Using dummy candle:', dummyCandle);
      this.onCandleClick(dummyCandle, 0);
    }
  }

  private onCandleClick(candleData: CandleData | null, dataIndex: number): void {
    console.log('Candle clicked:', candleData, 'Index:', dataIndex);

    if (!candleData && dataIndex !== undefined && this.chart) {
      const chartData = this.chart.getDataList();
      if (chartData && chartData[dataIndex]) {
        candleData = chartData[dataIndex];
      }
    }

    if (!candleData) {
      console.warn('No candle data available for index:', dataIndex);
      return;
    }

    this.clickedCandleData = {
      ...candleData,
      dataIndex: dataIndex,
      priceRange: (candleData.high - candleData.low).toFixed(2),
      bodySize: Math.abs(candleData.close - candleData.open).toFixed(2),
      isGreen: candleData.close > candleData.open,
    };

    this.showCandleDetails = true;
    console.log('Modal should show with data:', this.clickedCandleData);
  }

  getCandleAtIndex(index: number): CandleData | null {
    if (!this.chart) {
      return null;
    }
    const chartData = this.chart.getDataList();
    if (chartData && chartData[index]) {
      return chartData[index];
    }
    return null;
  }

  testCandleClick(): void {
    console.log('=== TEST CANDLE CLICK ===');
    if (!this.chart) {
      console.log('Chart not initialized');
      return;
    }
    const chartData = this.chart.getDataList();
    if (chartData && chartData.length > 0) {
      const lastIndex = chartData.length - 1;
      const lastCandle = chartData[lastIndex];
      this.onCandleClick(lastCandle, lastIndex);
    } else {
      console.log('No chart data available for test');
    }
  }

  forceShowModal(): void {
    console.log('=== FORCE SHOW MODAL ===');
    const dummyCandle: CandleData = {
      timestamp: Date.now(),
      open: 100,
      high: 110,
      low: 95,
      close: 105,
      volume: 1000,
    };
    this.onCandleClick(dummyCandle, 0);
  }

  onChartContainerRightClick(event: MouseEvent): void {
    console.log('=== CHART CONTAINER RIGHT-CLICKED (Angular) ===');
    console.log('Event:', event);
    console.log('Chart element right-clicked');

    event.preventDefault();
    event.stopPropagation();

    setTimeout(() => {
      this.getCanleDataFromClick(event);
    }, 10);
  }

  onChartContainerClick(event: MouseEvent): void {
    console.log('=== CHART CONTAINER LEFT-CLICKED (Angular) ===');
    console.log('Left-click detected - use right-click to view candle details');
  }

  private getCanleDataFromClick(event: MouseEvent): void {
    console.log('=== GETTING CANDLE DATA FROM CLICK ===');

    if (!this.chart) {
      console.log('Chart not initialized');
      return;
    }

    const chartData = this.chart.getDataList();
    console.log(
      'Available chart data:',
      chartData ? chartData.length : 0,
      'candles'
    );

    if (!chartData || chartData.length === 0) {
      console.log('No chart data available');
      return;
    }

    const rect = (event.target as HTMLElement).getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    console.log('Click coordinates relative to chart:', x, y);

    try {
      const convertResult = this.chart.convertFromPixel(
        { x, y },
        { paneId: 'candle_pane' }
      );
      console.log('Coordinate conversion result:', convertResult);

      if (
        convertResult &&
        convertResult.dataIndex !== undefined &&
        convertResult.dataIndex >= 0
      ) {
        const candle = chartData[convertResult.dataIndex];
        if (candle) {
          if (this.isClickOnCandle(x, y, convertResult)) {
            this.onCandleClick(candle, convertResult.dataIndex);
            return;
          } else {
            return;
          }
        }
      }
    } catch (error) {
      console.error(error);
    }

    if (this.lastCrosshairData && this.lastCrosshairData.kLineData) {
      const timeDiff = Date.now() - this.lastCrosshairData.timestamp;
      if (timeDiff < 100) {
        console.log('✅ Using recent crosshair data:', this.lastCrosshairData);
        this.onCandleClick(
          this.lastCrosshairData.kLineData,
          this.lastCrosshairData.dataIndex
        );
        return;
      }
    }

    try {
      const visibleRange = this.chart.getVisibleRange();
      console.log('Visible range:', visibleRange);

      if (visibleRange) {
        const clickRatio = x / rect.width;
        const visibleCount = visibleRange.to - visibleRange.from + 1;
        const estimatedIndex = Math.floor(
          visibleRange.from + clickRatio * visibleCount
        );

        console.log('Estimation:', {
          clickRatio,
          visibleCount,
          estimatedIndex,
          totalCandles: chartData.length,
        });

        if (estimatedIndex >= 0 && estimatedIndex < chartData.length) {
          if (this.isClickInCandleYRange(y, rect.height)) {
            const candle = chartData[estimatedIndex];
            console.log('✅ Found candle via estimation:', candle);
            this.onCandleClick(candle, estimatedIndex);
            return;
          } else {
            return;
          }
        }
      }
    } catch (error) {
      console.error('Error in estimation method:', error);
    }
  }

  private isClickOnCandle(x: number, y: number, convertResult: ConvertResult): boolean {
    return convertResult && convertResult.dataIndex !== undefined;
  }

  private isClickInCandleYRange(y: number, chartHeight: number): boolean {
    const candleAreaHeight = chartHeight * 0.75;
    return y >= 20 && y <= candleAreaHeight;
  }

  private setupRealTimeUpdates(): void {
    this.startRealTimeUpdates();
  }

  private startRealTimeUpdates(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }

    this.isRealTimeActive = true;
    this.intervalId = setInterval(() => {
      this.updateChartWithNewData();
    }, this.updateInterval);
  }

  private stopRealTimeUpdates(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRealTimeActive = false;
  }

  private updateChartWithNewData(): void {
    const currentTime = Date.now();
    const lastPrice = this.currentPrice || 3600;
    const priceChange = (Math.random() - 0.5) * 50;
    const newPrice = lastPrice + priceChange;
    const volume = Math.floor(Math.random() * 30000) + 20000;

    const newCandle: CandleData = {
      timestamp: currentTime,
      open: lastPrice + (Math.random() * 20 - 10),
      high: Math.max(lastPrice, newPrice) + Math.random() * 10,
      low: Math.min(lastPrice, newPrice) - Math.random() * 10,
      close: newPrice,
      volume: volume,
    };
    this.currentPrice = newPrice;
    if (this.chart) {
      this.chart.updateData(newCandle);
    }
  }
}
