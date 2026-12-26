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
  { id: "itec301", code: "ITEC301", name: "Human-Computer Interaction", lecturer: "Dr. Seth Alornyo", initials: "SA", department: "Information Technology", level: 300, room: "", time: "Thu · 3:00 PM – 5:00 PM", day: "Thursday", color: "mint", status: "Needs your voice", rating: 0, reviews: 0 },
  { id: "itec303", code: "ITEC303", name: "Software Engineering", lecturer: "Dr. Kingsford Obeng Kwakye", initials: "OK", department: "Information Technology", level: 300, room: "", time: "Thu · 10:00 AM – 12:00 PM", day: "Thursday", color: "peach", status: "Needs your voice", rating: 0, reviews: 0 },
  { id: "itec305", code: "ITEC305", name: "Information Systems Project Management", lecturer: "Dr. Kingsford Obeng Kwakye", initials: "OK", department: "Information Technology", level: 300, room: "", time: "Thu · 12:00 PM – 2:00 PM", day: "Thursday", color: "lavender", status: "Needs your voice", rating: 0, reviews: 0 },
  { id: "itec311", code: "ITEC311", name: "Advance Web Programming", lecturer: "Mr. Frimpong Bill Kissi", initials: "BK", department: "Information Technology", level: 300, room: "", time: "Fri · 9:00 AM – 11:00 AM", day: "Friday", color: "blue", status: "Needs your voice", rating: 0, reviews: 0 },
  { id: "itec313", code: "ITEC313", name: "Cloud Computing and Communication", lecturer: "Mr. Charles Fomevor", initials: "CF", department: "Information Technology", level: 300, room: "", time: "Wed · 12:30 PM – 3:00 PM", day: "Wednesday", color: "rose", status: "Needs your voice", rating: 0, reviews: 0 },
  { id: "comp301", code: "COMP301", name: "Data Structure & Algorithm", lecturer: "Mr. Emmanuel Kyei", initials: "EK", department: "Computer Science", level: 300, room: "", time: "Wed · 12:00 PM – 2:00 PM", day: "Wednesday", color: "mint", status: "Needs your voice", rating: 0, reviews: 0 },
  { id: "comp303", code: "COMP303", name: "Operating System", lecturer: "Mr. Prince Modey", initials: "PM", department: "Computer Science", level: 300, room: "", time: "Mon · 9:00 AM – 11:00 AM", day: "Monday", color: "peach", status: "Needs your voice", rating: 0, reviews: 0 },
  { id: "comp305", code: "COMP305", name: "Artificial Intelligence", lecturer: "Dr. George K. Agordzo", initials: "KA", department: "Computer Science", level: 300, room: "", time: "Fri · 2:00 PM – 4:00 PM", day: "Friday", color: "lavender", status: "Needs your voice", rating: 0, reviews: 0 },
  { id: "comp309", code: "COMP309", name: "Intro. to Web Technology", lecturer: "Dr. Nana Baah Gyan", initials: "BG", department: "Computer Science", level: 300, room: "", time: "Tue · 7:00 AM – 10:00 AM", day: "Tuesday", color: "blue", status: "Needs your voice", rating: 0, reviews: 0 },
  { id: "comp311", code: "COMP311", name: "Programming Languages", lecturer: "Mr. Justice Williams Asare", initials: "WA", department: "Computer Science", level: 300, room: "", time: "Mon · 2:00 PM – 5:00 PM", day: "Monday", color: "rose", status: "Needs your voice", rating: 0, reviews: 0 },
  { id: "comp321", code: "COMP321", name: "Numerical Methods", lecturer: "Mr. Frederick Gardiner", initials: "FG", department: "Computer Science", level: 300, room: "", time: "Tue · 11:00 AM – 2:00 PM", day: "Tuesday", color: "mint", status: "Needs your voice", rating: 0, reviews: 0 },
  { id: "ce302", code: "CE 302", name: "Structural Analysis", lecturer: "Dr. Samuel Kofi", initials: "SK", department: "Civil Engineering", level: 300, room: "Engineering 02", time: "Mon · 1:30 PM", day: "Monday", color: "blue", status: "Needs your voice", rating: 4.2, reviews: 25 },
  { id: "ce305", code: "CE 305", name: "Fluid Mechanics", lecturer: "Mrs. Lydia Addo", initials: "LA", department: "Civil Engineering", level: 300, room: "Engineering 04", time: "Tue · 9:00 AM", day: "Tuesday", color: "mint", status: "Needs your voice", rating: 4.1, reviews: 22 },
  { id: "it401", code: "IT 401", name: "Enterprise Systems", lecturer: "Dr. Kwame Agyeman", initials: "KA", department: "Information Technology", level: 400, room: "A-206", time: "Fri · 10:00 AM", day: "Friday", color: "lavender", status: "Needs your voice", rating: 4.3, reviews: 26 },
  { id: "cs401", code: "CS 401", name: "Software Engineering", lecturer: "Mrs. Ama Darko", initials: "AD", department: "Computer Science", level: 400, room: "A-210", time: "Fri · 8:00 AM", day: "Friday", color: "peach", status: "Needs your voice", rating: 4.7, reviews: 36 },
  { id: "ce402", code: "CE 402", name: "Construction Management", lecturer: "Dr. Nana Osei", initials: "NO", department: "Civil Engineering", level: 400, room: "Engineering 06", time: "Thu · 2:00 PM", day: "Thursday", color: "peach", status: "Needs your voice", rating: 4.5, reviews: 29 }
];

module.exports = { FACULTY, seedCourses };
