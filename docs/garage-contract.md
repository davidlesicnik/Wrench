# Online garage contract

Android v13 reads the vehicle list with `GET api/vehicles` relative to the configured server base and sends the API key in the `x-api-key` header. A successful JSON array authenticates the session, including an empty array. [API at f758029](https://github.com/davidlesicnik/wrench-android/blob/f758029/app/src/main/java/com/lesicnik/wrench/data/remote/LubeLoggerApi.kt)

The garage keys rows by integer `id`, labels them with `make`, `model`, `year` and optional `licensePlate`, and uses `isElectric` for the electric indicator. A nonblank `soldDate` puts the row in the sold section. Garage cards show the configured LubeLogger photo. Missing, default and unavailable images use car or electric placeholders. Wrench fetches same-origin photos with its server-side key. The response also carries `imageLocation`, `odometerUnit` and `useHours`. The latest reading comes from separate data. [Android vehicle model](https://github.com/davidlesicnik/wrench-android/blob/f758029/app/src/main/java/com/lesicnik/wrench/data/remote/Vehicle.kt)

The browser tests use synthetic [garage](../tests/fixtures/lubelogger/garage.json) and [empty](../tests/fixtures/lubelogger/empty.json) responses.
