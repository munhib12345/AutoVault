const db = require("./backend/database");

const existing = db.prepare("SELECT COUNT(*) AS total FROM cars").get().total;

if (existing > 1) {
    console.log("Sample cars were already added. Nothing to do.");
    process.exit(0);
}

const insert = db.prepare(`
    INSERT INTO cars (
        title, brand, model, year, price, mileage,
        condition, transmission, fuel, image, description, location
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const sampleCars = [
    ["Honda Civic Oriel 1.8 i-VTEC CVT", "Honda", "Civic Oriel", 2021, 5850000, 38000, "Used", "Automatic", "Petrol", "", "Single owner, regularly serviced, excellent condition.", "Lahore"],
    ["Suzuki Alto VXR", "Suzuki", "Alto", 2024, 2850000, 0, "New", "Manual", "Petrol", "", "Brand new, available for immediate delivery.", "Islamabad"],
    ["Kia Sportage Alpha", "Kia", "Sportage", 2022, 8900000, 29000, "Used", "Automatic", "Petrol", "", "Well maintained SUV with full service history.", "Karachi"],
    ["Hyundai Tucson AWD Ultimate", "Hyundai", "Tucson", 2024, 10500000, 0, "New", "Automatic", "Petrol", "", "New Tucson with panoramic sunroof and AWD.", "Rawalpindi"],
    ["BMW 330i M Sport", "BMW", "3 Series", 2020, 14500000, 41000, "Used", "Automatic", "Petrol", "", "Imported, clean condition, original paint.", "Karachi"],
    ["Mercedes-Benz C200 AMG Line", "Mercedes-Benz", "C-Class", 2019, 12800000, 52000, "Used", "Automatic", "Petrol", "", "Imported, premium package, very well kept.", "Lahore"],
    ["Toyota Yaris ATIV X 1.5", "Toyota", "Yaris", 2023, 5400000, 15000, "Used", "Automatic", "Petrol", "", "Low mileage, first owner, bumper to bumper original.", "Faisalabad"],
    ["Toyota Fortuner 2.8 Sigma 4", "Toyota", "Fortuner", 2024, 16900000, 0, "New", "Automatic", "Diesel", "", "Brand new 4x4 SUV, ready for delivery.", "Islamabad"]
];

const addAll = db.transaction(list => {
    for (const car of list) {
        insert.run(...car);
    }
});

addAll(sampleCars);

console.log(`Added ${sampleCars.length} sample cars.`);