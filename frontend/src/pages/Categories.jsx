import { Link } from "react-router-dom";
import { FaArrowRight } from "react-icons/fa";
import Navbar from "../components/Navbar";

const categories = [
  {
    title: "Movies",
    description: "Find out what people think before you watch.",
    items: [
      ["Action", "/category/movies/action"],
      ["Adventure", "/category/movies/adventure"],
      ["Comedy", "/category/movies/comedy"],
      ["Drama", "/category/movies/drama"],
      ["Horror", "/category/movies/horror"],
      ["Sci-Fi", "/category/movies/sci-fi"],
      ["Thriller", "/category/movies/thriller"],
      ["Romance", "/category/movies/romance"],
    ],
  },
  {
    title: "Games",
    description: "See what gamers have to say.",
    items: [
      ["PC", "/games?platform=PC"],
      ["PlayStation", "/games?platform=PlayStation"],
      ["Xbox", "/games?platform=Xbox"],
      ["Nintendo", "/games?platform=Nintendo%20Switch"],
      ["Mobile", "/games?platform=Mobile"],
    ],
  },
];

function Categories() {
  return (
    <div className="site">
      <Navbar />

      <main className="categories-page">
        <section className="categories-hero">
          <h1>
            Find your
            <br />
            <em>category.</em>
          </h1>

          <p className="categories-description">
            Explore reviews across movies and games — everything worth having an opinion about.
          </p>
        </section>

        <section className="categories-list">
          {categories.map((category, index) => (
            <div className="category-section" key={category.title}>
              <div className="category-number">0{index + 1}</div>

              <div className="category-content">
                <div className="category-heading">
                  <h2>{category.title}</h2>
                  <p>{category.description}</p>
                </div>

                <div className="subcategory-grid">
                  {category.items.map(([name, path]) => (
                    <Link key={name} to={path} className="subcategory">
                      <span>{name}</span>
                      <span className="subcategory-arrow">
                        <FaArrowRight style={{ fontSize: "11px" }} />
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}

export default Categories;
