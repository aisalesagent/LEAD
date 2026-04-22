import { Actor } from 'apify';
import { PlaywrightCrawler } from 'crawlee';

await Actor.init();

const input = await Actor.getInput();
const {
    search = 'restaurant',
    location = 'Dhaka',
    maxResults = 20,
} = input;

const startUrl = `https://www.google.com/maps/search/${encodeURIComponent(search + ' ' + location)}`;

const results = [];

const crawler = new PlaywrightCrawler({
    maxRequestsPerCrawl: 1,
    launchContext: {
        launchOptions: {
            headless: true,
        },
    },

    async requestHandler({ page, log }) {
        log.info(`Searching for: ${search} in ${location}`);

        // Wait for listings
        await page.waitForSelector('div[role="feed"]', { timeout: 60000 });

        // Scroll to load more results
        let previousHeight;
        for (let i = 0; i < 10; i++) {
            const currentHeight = await page.evaluate(() => {
                const el = document.querySelector('div[role="feed"]');
                el.scrollBy(0, 1000);
                return el.scrollHeight;
            });

            if (currentHeight === previousHeight) break;
            previousHeight = currentHeight;
            await page.waitForTimeout(2000);
        }

        const listings = await page.$$('div[role="feed"] > div');

        log.info(`Found ${listings.length} listings`);

        for (let i = 0; i < listings.length && results.length < maxResults; i++) {
            try {
                const listing = listings[i];

                await listing.click();
                await page.waitForTimeout(2000);

                const name = await page.$eval('h1', el => el.innerText).catch(() => null);

                const rating = await page.$eval('div[role="img"]', el => el.getAttribute('aria-label')).catch(() => null);

                const address = await page.$$eval('button[data-item-id="address"]', els => els[0]?.innerText).catch(() => null);

                const phone = await page.$$eval('button[data-item-id^="phone"]', els => els[0]?.innerText).catch(() => null);

                const website = await page.$$eval('a[data-item-id="authority"]', els => els[0]?.href).catch(() => null);

                const url = page.url();

                // FILTER: Only include if NO website
                if (!website) {
                    const data = {
                        name,
                        rating,
                        address,
                        phone,
                        website,
                        googleMapsUrl: url,
                    };

                    results.push(data);

                    log.info(`Added: ${name}`);
                }

            } catch (err) {
                log.warning(`Error processing listing: ${err.message}`);
            }
        }

        await Actor.pushData(results);
    },
});

await crawler.run([startUrl]);

await Actor.exit();
