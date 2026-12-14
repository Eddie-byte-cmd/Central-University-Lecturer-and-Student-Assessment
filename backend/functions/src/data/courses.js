"use strict";

/**
 * Canonical course catalog seed, copied from the frozen `data.js` fixtures so
 * the backend and the current UI agree on course IDs, codes and lecturers.
 *
 * `rating`/`reviews` here are seed baselines only. The backend recomputes the
 * live rating from `ratingSum / reviews`, and every new evaluation increments
 * those counters.
 */

const FACULTY = "School of Engineering and Technology";

const seedCourses = [
  { id: "it302", code: "IT 302", name: "Human Computer Interaction", lecturer: "Mr. Michael Nartey", initials: "MN", department: "Information Technology", level: 300, room: "Lab 03", time: "Mon · 9:00 AM", day: "Monday", color: "mint", status: "Needs your voice", rating: 4.8, reviews: 31 },
  { id: "it304", code: "IT 304", name: "Network Security", lecturer: "Mrs. Grace Mensah", initials: "GM", department: "Information Technology", level: 300, room: "Lab 05", time: "Wed · 1:30 PM", day: "Wednesday", color: "blue", status: "Needs your voice", rating: 4.5, reviews: 28 },
  { id: "it401", code: "IT 401", name: "Enterprise Systems", lecturer: "Dr. Kwame Agyeman", initials: "KA", department: "Information Technology", level: 400, room: "A-206", time: "Fri · 10:00 AM", day: "Friday", color: "lavender", status: "Needs your voice", rating: 4.3, reviews: 26 },
  { id: "cs301", code: "CS 301", name: "Database Systems", lecturer: "Dr. Efua Asante", initials: "EA", department: "Computer Science", level: 300, room: "Lab 02", time: "Tue · 10:00 AM", day: "Tuesday", color: "lavender", status: "Needs your voice", rating: 4.6, reviews: 34 },
  { id: "cs308", code: "CS 308", name: "Artificial Intelligence", lecturer: "Mr. Kojo Mensah", initials: "KM", department: "Computer Science", level: 300, room: "Lab 04", time: "Thu · 11:00 AM", day: "Thursday", color: "rose", status: "Needs your voice", rating: 4.4, reviews: 30 },
  { id: "cs401", code: "CS 401", name: "Software Engineering", lecturer: "Mrs. Ama Darko", initials: "AD", department: "Computer Science", level: 400, room: "A-210", time: "Fri · 8:00 AM", day: "Friday", color: "peach", status: "Needs your voice", rating: 4.7, reviews: 36 },
  { id: "ce302", code: "CE 302", name: "Structural Analysis", lecturer: "Dr. Samuel Kofi", initials: "SK", department: "Civil Engineering", level: 300, room: "Engineering 02", time: "Mon · 1:30 PM", day: "Monday", color: "blue", status: "Needs your voice", rating: 4.2, reviews: 25 },
  { id: "ce305", code: "CE 305", name: "Fluid Mechanics", lecturer: "Mrs. Lydia Addo", initials: "LA", department: "Civil Engineering", level: 300, room: "Engineering 04", time: "Tue · 9:00 AM", day: "Tuesday", color: "mint", status: "Needs your voice", rating: 4.1, reviews: 22 },
  { id: "ce402", code: "CE 402", name: "Construction Management", lecturer: "Dr. Nana Osei", initials: "NO", department: "Civil Engineering", level: 400, room: "Engineering 06", time: "Thu · 2:00 PM", day: "Thursday", color: "peach", status: "Needs your voice", rating: 4.5, reviews: 29 }
];

module.exports = { FACULTY, seedCourses };
